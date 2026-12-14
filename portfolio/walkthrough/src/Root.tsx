import { Composition } from "remotion";
import { ApprovalWalk, approvalFrames } from "./ApprovalWalk";
import { approval as brackwaterApproval } from "./brackwater/approval";
import { brackwater } from "./brackwater/company";
import { approval as corvaneApproval } from "./corvane/approval";
import { corvane } from "./corvane/company";
import { approval as fellwrightApproval } from "./fellwright/approval";
import { fellwright } from "./fellwright/company";
import { approval as larkmoorApproval } from "./larkmoor/approval";
import { larkmoor } from "./larkmoor/company";
import { framesFor, GraphWalk } from "./GraphWalk";
import { approval as wrenfieldApproval } from "./wrenfield/approval";
import { wrenfield } from "./wrenfield/company";

// Each composition is wrapped, because Remotion turns default props into JSON and would drop the scene components.
const compositions = [
  { company: brackwater, approval: brackwaterApproval },
  { company: wrenfield, approval: wrenfieldApproval },
  { company: larkmoor, approval: larkmoorApproval },
  { company: fellwright, approval: fellwrightApproval },
  { company: corvane, approval: corvaneApproval },
].map(({ company, approval }) => ({
  id: company.id,
  approvalFrames: approvalFrames(approval),
  Approval: () => <ApprovalWalk approval={approval} />,
  graphFrames: framesFor(company),
  Graph: () => <GraphWalk company={company} />,
}));

export const Root = () => (
  <>
    {compositions.map((c) => <Composition key={c.id} id={`${c.id}-approval`} component={c.Approval} durationInFrames={c.approvalFrames} fps={30} width={1280} height={720} />)}
    {compositions.map((c) => <Composition key={c.id} id={`${c.id}-graph`} component={c.Graph} durationInFrames={c.graphFrames} fps={30} width={1920} height={1080} />)}
  </>
);
