import Boot from '@/components/Boot';

// A new dashboard is a card here, its entry in the menu of src/lib/menu.ts and its folder.
export default function Summary() {
  return (
    <>
      <aside id="menu" className="menu" />

      <main className="page">
        <div className="title" id="headline"><span className="dot" /><span data-i18n="summary.title">Summary</span></div>
        <div className="alerts" id="alerts" />

        <div className="section" data-i18n="menu.shopping">Shopping</div>
        <div className="grid summary">
          <a className="card summary" href="groceries/" id="groceries-card">
            <div className="head">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11h10.2L20 7H6.2" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></svg>
              <h2 data-i18n="menu.groceries">Groceries</h2><span className="spacer" /><span className="dot" id="groceries-dot" />
            </div>
            <div className="stat">
              <div className="value" id="groceries-value">—</div>
              <div className="sub" id="groceries-sub" data-i18n="summary.loading">Loading prices…</div>
            </div>
            <div className="lines" id="groceries-lines" />
            <div className="foot" id="groceries-foot" />
          </a>
        </div>
      </main>

      <Boot page="summary" />
    </>
  );
}
