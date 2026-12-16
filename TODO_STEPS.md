# TODO STEPS
# Week 1: Foundations
## Day 1: Set up

Make a new folder ai-orchestrator-lab and run git init.
Create a public GitHub repo with the same name.
Install Node and Python packages: @langchain/langgraph, @modelcontextprotocol/sdk, langgraph (Python).
Get one model API key working with a "hello" call.
## Day 2: Your first graph

Follow the LangGraph quickstart and build a graph with 2 nodes and 1 edge.
Run it and print the state after each node.
Commit with the message "first graph."
## Day 3: Branching

Add a conditional edge that routes to node A or node B based on the state.
Add a loop that retries a node up to 3 times.
Commit.
## Day 4: Memory and pause

Add a checkpointer (MemorySaver, then SQLite).
Add an interrupt() that pauses the graph until you type "approve."
Commit. This human approval step is the core skill employers want to see.
## Day 5: Your first MCP server

Follow the MCP quickstart and build a server with one tool, such as get_time or read_file.
Connect it to Claude Desktop or Claude Code and watch the model call it.
Commit.
## Day 6: Connect the two

Have your LangGraph agent call your MCP tool.
Write a 5-line README explaining what it does.
## Day 7: Update your profile

Change your LinkedIn headline to "AI Orchestrator | LangGraph · MCP · Agent Workflows | Python · React."
Post one short LinkedIn note: "Week 1 of building agent workflows. Here's my first graph," with the repo link.
Weeks 2–4: Flagship project
Build one orchestrator that coordinates several agents and tools and has a human approval step. You already have a good candidate in your job-search app. It's a real multi-step pipeline: scan, score, tailor, truth-check, then a human approves before anything is submitted. Rebuild that flow as an explicit LangGraph graph with MCP tools. One small piece per day:

Draw the graph on paper first, with its nodes, edges and approval points.
Build one node per day.
Turn each external action into an MCP tool, such as "search jobs" or "save draft."
Add a guardrail node that blocks unsafe or unverified actions.
Build a simple React page that shows the graph running, with Approve and Reject buttons.
Write 10 tests that try to break the guardrails.
Record a 2-minute screen video of it running.
Week 2 onward, in parallel: Applications
Start these now. Don't wait for the project to be finished.

Resume: rewrite the summary and top section around orchestration. I can draft this from your verified facts.
Every weekday: apply to 2 roles with "AI engineer," "agent," "LLM," "applied AI" or "forward deployed" in the title.
Every week: message 3 people who work at AI companies.
Every week: post one LinkedIn update on what you built.
Weeks 5–12: Polish and interviews
Weekly: add one feature to the flagship project, such as cost tracking, evals or a second agent.
Weekly: practice one interview question out loud, such as "Design an agent that does X safely" or "How do you stop prompt injection?"
Ongoing: keep the applications and posts going.