import { mount } from "../StepsApp";
import { caseWalk, rookhollow } from "./company";

const n = Number(new URLSearchParams(location.search).get("case"));
// Each case is checked as it is built, so only the one asked for is built here.
mount(n === 1 || n === 2 || n === 4 || n === 5 ? caseWalk(n) : rookhollow);
