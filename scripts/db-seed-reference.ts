/**
 * Seeds platform reference data: ISO 3166-1 alpha-2 jurisdictions (country
 * level) with English names from the ICU data shipped with Node.js.
 * This is reference data, not legal coverage: no jurisdiction packs are created.
 */
import { Pool } from "pg";

const ISO_3166_1 =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );

async function main() {
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url) throw new Error("DATABASE_MIGRATION_URL is required");
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const pool = new Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into jurisdictions (code, name, level) values ('EU', 'European Union', 'SUPRANATIONAL')
       on conflict (code) do update set name = excluded.name`,
    );
    for (const code of ISO_3166_1) {
      await client.query(
        `insert into jurisdictions (code, name, level) values ($1, $2, 'COUNTRY')
         on conflict (code) do update set name = excluded.name`,
        [code, names.of(code) ?? code],
      );
    }
    await client.query("commit");
    console.log(`Seeded ${ISO_3166_1.length + 1} jurisdictions. Jurisdiction packs: 0 (none validated).`);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
