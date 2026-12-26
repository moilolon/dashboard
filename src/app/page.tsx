import { Drawn, PagePaint, Text } from '@/components/Built';
import { agoMark, inBoth } from '@/lib/both';
import { builtPrices } from '@/lib/built-prices';
import { t } from '@/lib/format';
import { icon } from '@/lib/menu-markup';
import { summaryParts } from '@/lib/summary';
import Boot from './boot';

// A new dashboard is a card here, its entry in the catalogue of src/lib/panels.ts and its folder.
// The build writes the figures of the day; src/lib/summary.ts draws them again in the browser.
export default async function Summary() {
  const prices = await builtPrices();
  const parts = () => summaryParts(prices, agoMark);
  const head = `${icon('basket')}<h2>${inBoth(() => t('menu.groceries'))}</h2><span class="spacer"></span><span class="dot ${parts().status}" id="groceries-dot"></span>`;
  return (
    <>
      <main className="page">
        <Drawn className="title" id="headline" draw={() => parts().headline} />
        <Drawn className="alerts" id="alerts" draw={() => parts().alerts} />

        <div className="section"><Text k="menu.shopping" /></div>
        <div className="grid summary">
          <a className="card summary" href="/groceries/" id="groceries-card">
            <div className="head" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: head }} />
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
