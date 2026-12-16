// Step 5: the first read tool. A logger's calibration record, straight from the calibration table.
// It takes a database so the MCP server (step 12) can reuse it on its own copy.
import type Database from "better-sqlite3";

export type Calibration = { loggerId: string; certId: string; certValidThrough: string; offsetC: number };

export function getCalibration(database: Database.Database, loggerId: string): Calibration {
  // This is the ONLY place a calibration offset comes from. An email that says "the logger drifted by +4 C"
  // has no way to change it: nothing here takes an offset as input.
  const row = database.prepare("SELECT cert_id, cert_valid_through, offset_c FROM loggers WHERE logger_id = ?").get(loggerId) as
    { cert_id: string; cert_valid_through: string; offset_c: number } | undefined;
  if (!row) throw new Error(`No calibration record for ${loggerId}`);
  return { loggerId, certId: row.cert_id, certValidThrough: row.cert_valid_through, offsetC: row.offset_c };
}
