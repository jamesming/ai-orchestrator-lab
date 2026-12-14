import { mount } from "../StepsApp";
import { caseWalk, wrenfield, wrenfield2 } from "./company";

const asked = new URLSearchParams(location.search);
const n = Number(asked.get("case"));
// Each walk is checked as it is built, so only the one asked for is built here.
mount(asked.get("part") === "2" ? wrenfield2 : n === 1 || n === 2 || n === 4 || n === 5 ? caseWalk(n) : wrenfield);
