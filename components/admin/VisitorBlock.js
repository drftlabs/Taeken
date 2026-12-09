import WatchRecording from "./WatchRecording";
import { actionLabel, visitorName, fmtSecs } from "@/lib/visitors";
import { dateFmt } from "@/lib/format";

/** Visitor timeline for an order or abandoned cart. `data` = loadVisitorBlock(); `s` = site settings. */
export default function VisitorBlock({ data, s }) {
  if (!data?.v && !data?.tl) return <p className="mut" style={{ fontSize: 13 }}>No visitor record for this one (it was placed before visitor tracking, or tracking was blocked).</p>;
  const { v, tl } = data;
  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Visitor {v ? <span className="mut" style={{ fontSize: 14, fontWeight: 400 }}>{visitorName(v.no)}</span> : null}</h2>
      {tl ? <table className="tbl" style={{ marginBottom: 10 }}><tbody>
        <tr><td className="mut">First seen</td><td>{dateFmt(tl.firstSeen)}{tl.visits > 1 ? ` · ${tl.visits} visits` : ""}</td></tr>
        <tr><td className="mut">Landing page</td><td>{tl.landing}</td></tr>
        <tr><td className="mut">Time before first add to bag</td><td>{tl.toFirstBag == null ? "Did not add to bag" : fmtSecs(tl.toFirstBag)}</td></tr>
        <tr><td className="mut">Checkout opened → order placed</td><td>{tl.checkoutToOrder == null ? "-" : fmtSecs(tl.checkoutToOrder)}</td></tr>
        <tr><td className="mut">Last action</td><td>{actionLabel(tl.lastAction)}</td></tr>
      </tbody></table> : <p className="mut" style={{ fontSize: 13 }}>No page events found for this visitor.</p>}
      <WatchRecording vid={v?.vid} lastSeen={v?.last_seen} enabled={!!(s?.clarity_id || process.env.NEXT_PUBLIC_CLARITY_ID)} url={s?.clarity_url} />
    </div>
  );
}
