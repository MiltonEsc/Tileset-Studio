// Keep the original UTC bucket so a slow failure never debits the next day.
export function artQuota(db){
  return {
    async charge(id,units){
      const {rows:[row]}=await db.query(
        "select reserve_art_units($1,$2) as ok,(now() at time zone 'UTC')::date::text as bucket",
        [id,units])
      return row.ok&&row.bucket
    },
    async refund(id,units,bucket){
      const result=await db.query(
        'update art_quota set spent=greatest(0,spent-$2) where account=$1 and bucket=$3',
        [id,units,bucket])
      return result.rowCount===1
    },
  }
}
