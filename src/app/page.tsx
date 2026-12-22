import { Drawn, PagePaint, Text } from '@/components/Built';
import { agoMark } from '@/lib/both';
import { builtPrices } from '@/lib/built-prices';
import { summaryParts } from '@/lib/summary';
import Boot from './boot';

// A new dashboard is a card here, its entry in the menu of src/lib/menu-markup.ts and its folder.
// The build writes the figures of the day; src/lib/summary.ts draws them again in the browser.
export default async function Summary() {
  const prices = await builtPrices();
  const parts = () => summaryParts(prices, agoMark);
  return (
    <>
      <main className="page">
        <Drawn className="title" id="headline" draw={() => parts().headline} />
        <Drawn className="alerts" id="alerts" draw={() => parts().alerts} />

        <div className="section"><Text k="menu.shopping" /></div>
        <div className="grid summary">
          <a className="card summary" href="/groceries/" id="groceries-card">
            <div className="head">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11h10.2L20 7H6.2" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></svg>
              <h2><Text k="menu.groceries" /></h2><span className="spacer" /><span className={`dot ${parts().status}`} id="groceries-dot" suppressHydrationWarning />
            </div>
            <div className="stat">
              <Drawn className="value" id="groceries-value" draw={() => parts().value} />
              <Drawn className="sub" id="groceries-sub" draw={() => parts().sub} />
            </div>
            <Drawn className="lines" id="groceries-lines" draw={() => parts().lines} />
            <Drawn className="foot" id="groceries-foot" draw={() => parts().foot} />
          </a>
        </div>
      </main>
      <PagePaint />

      <Boot />
    </>
  );
}
