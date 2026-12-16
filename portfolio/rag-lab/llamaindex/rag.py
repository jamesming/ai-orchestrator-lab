"""The same RAG retrieval as ../lib.mjs, done with LlamaIndex + Qdrant. Read it top to bottom: it is four steps."""

import hashlib
import json
import os
import urllib.request
import uuid
from pathlib import Path
from typing import Any

import qdrant_client
from llama_index.core import Settings, StorageContext, VectorStoreIndex
from llama_index.core.embeddings import BaseEmbedding
from llama_index.core.llms import MockLLM
from llama_index.core.schema import TextNode
from llama_index.core.vector_stores import FilterOperator as Op
from llama_index.core.vector_stores import MetadataFilter as F
from llama_index.core.vector_stores import MetadataFilters
from llama_index.vector_stores.qdrant import QdrantVectorStore
from pydantic import PrivateAttr

LAB = Path(__file__).resolve().parent.parent
WREN = LAB.parent / "wrenfield-health" / "fixtures"
CHUNKS = [json.loads(line) for line in (WREN / "corpus" / "chunks.jsonl").read_text().splitlines() if line]
MIN_OCR = json.loads((WREN / "seed.json").read_text())["rules"]["ocrMinConfidence"]
LABELS = json.loads((LAB / "labels.json").read_text())
TENANT = "t-jvfm"

QDRANT_URL = os.environ.get("QDRANT_URL", "http://127.0.0.1:6333")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")

# Each embedding model was trained with its own prefixes for "what you search with" and "what you search in".
MODELS = {
    "nomic": dict(
        model="nomic-embed-text",
        url=f"{OLLAMA_URL}/v1/embeddings",
        query_prefix="search_query: ",
        doc_prefix="search_document: ",
    ),
    "gemma": dict(  # what the hand-built lab uses. Its vectors are already in ../.embeddings-cache.json, so no server is needed.
        model="mlx-community/embeddinggemma-2-8bit",
        url="http://127.0.0.1:11235/v1/embeddings",
        query_prefix="task: search result | query: ",
        doc_prefix="title: none | text: ",
    ),
}


# STEP 1. Tell LlamaIndex how to embed. (There is a ready-made OllamaEmbedding; writing it out shows there is no magic,
# and lets us reuse the hand-built lab's cached vectors, so both versions search with identical numbers.)
class Embedder(BaseEmbedding):
    url: str
    query_prefix: str
    doc_prefix: str
    _cache: dict = PrivateAttr(default_factory=dict)

    def model_post_init(self, context: Any) -> None:
        super().model_post_init(context)
        cache_file = LAB / ".embeddings-cache.json"
        if cache_file.exists():
            self._cache = json.loads(cache_file.read_text())  # read only

    def _embed(self, text: str) -> list[float]:
        key = hashlib.sha1(f"{self.model_name}\n{text}".encode()).hexdigest()
        if key not in self._cache:
            body = json.dumps({"model": self.model_name, "input": [text]}).encode()
            req = urllib.request.Request(self.url, body, {"content-type": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as res:
                self._cache[key] = json.load(res)["data"][0]["embedding"]
        return self._cache[key]

    def _get_text_embedding(self, text: str) -> list[float]:
        return self._embed(self.doc_prefix + text)

    def _get_query_embedding(self, query: str) -> list[float]:
        return self._embed(self.query_prefix + query)

    async def _aget_query_embedding(self, query: str) -> list[float]:
        return self._get_query_embedding(query)


# STEP 2. Turn each chunk into a LlamaIndex "node".
def to_node(chunk: dict) -> TextNode:
    meta = {k: v for k, v in chunk.items() if k != "text"}
    meta["verifiedSource"] = int(meta["verifiedSource"])  # LlamaIndex filters don't accept booleans, so true/false is stored as 1/0
    return TextNode(
        id_=str(uuid.uuid5(uuid.NAMESPACE_URL, chunk["chunkId"])),  # Qdrant only takes UUIDs or integers as IDs
        text=chunk["text"],
        metadata=meta,
        # IMPORTANT: by default LlamaIndex pastes all metadata in front of the text before embedding it.
        excluded_embed_metadata_keys=list(meta),
        excluded_llm_metadata_keys=[k for k in meta if k != "chunkId"],  # the chat model sees the ID, to cite it
    )


# STEP 3. Embed the nodes and store them in Qdrant. Rebuilt on every run: it is 15 chunks.
def build_index(which: str) -> VectorStoreIndex:
    cfg = MODELS[which]
    Settings.embed_model = Embedder(model_name=cfg["model"], url=cfg["url"], query_prefix=cfg["query_prefix"], doc_prefix=cfg["doc_prefix"])
    Settings.llm = MockLLM()  # otherwise LlamaIndex reaches for OpenAI. ask.py passes its own Ollama model.
    client = qdrant_client.QdrantClient(url=QDRANT_URL)
    name = f"wrenfield-{which}"
    if client.collection_exists(name):
        client.delete_collection(name)
    store = QdrantVectorStore(client=client, collection_name=name)
    return VectorStoreIndex([to_node(c) for c in CHUNKS], storage_context=StorageContext.from_defaults(vector_store=store))


# STEP 4. Search, with the filter applied inside Qdrant, before ranking. Same rules as widePool and chartPool in ../lib.mjs.
def filters_for(patient: str | None, strict: bool) -> MetadataFilters:
    if patient is None:
        return MetadataFilters(filters=[F(key="docType", value="guideline", operator=Op.EQ)])
    rules = [
        F(key="docType", value="guideline", operator=Op.NE),
        F(key="tenantId", value=TENANT, operator=Op.EQ),
        F(key="verifiedSource", value=1, operator=Op.EQ),
        F(key="ocrConfidence", value=MIN_OCR, operator=Op.GTE),
    ]
    if strict:
        rules.append(F(key="patientId", value=patient, operator=Op.EQ))
    return MetadataFilters(filters=rules)


def search(index: VectorStoreIndex, query: str, patient: str | None, strict: bool, k: int = len(CHUNKS)):
    return index.as_retriever(similarity_top_k=k, filters=filters_for(patient, strict)).retrieve(query)
