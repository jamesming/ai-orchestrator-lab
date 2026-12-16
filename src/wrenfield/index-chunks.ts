// Step 12b: fill the vector database. Run once, and again whenever the chunks change:  npm run wren:index
import { buildIndex, COLLECTION } from "./lib/vector.js";

console.log(`${await buildIndex()} chunks embedded and stored in Qdrant, collection "${COLLECTION}"`);
