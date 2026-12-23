import type { Metadata } from 'next';
import { Back, Drawn, Option, PagePaint, Text } from '@/components/Built';
import { inSpanish, updatedMark } from '@/lib/both';
import { builtPrices } from '@/lib/built-prices';
import { t } from '@/lib/format';
import { builtGroceries } from '@/lib/groceries';
import { STORES } from '@/lib/prices';
import Boot from './boot';

// The title is in English; the page puts it in the language of the visitor
export const metadata: Metadata = { title: 'Groceries · Dashboards' };

// The build writes what the page opens with, down to the figures; the charts and the products are
// drawn in the browser (src/lib/groceries.ts), and the stylesheet keeps their room.
export default async function Groceries() {
  const prices = await builtPrices();
  const { categories, stats } = builtGroceries(prices);
  return (
    <>
      <main className="page">
        <Back />
        <div className="toolbar">
          <div className="button-group" id="period" role="group" data-i18n-label="groceries.period">
            <button data-days="30"><Text k="groceries.days30" /></button>
            <button data-days="90" className="current"><Text k="groceries.days90" /></button>
            <button data-days="365"><Text k="groceries.year" /></button>
            <button data-days="0"><Text k="groceries.all" /></button>
          </div>
          <div className="button-group" id="store" role="group" data-i18n-label="groceries.store">
            <button data-store="" className="current"><Text k="groceries.all" /></button>
            {STORES.map((s) => <button key={s.name} data-store={s.name}><span className={`dot ${s.cls}`} />{s.name}</button>)}
          </div>
          <select className="field" id="category" data-i18n-label="groceries.category">
            <Option value="" k="groceries.allCategories" />
            {categories.map((c) => (c ? <option key={c} value={c}>{c}</option> : <Option key="-" value="-" k="groceries.noCategory" />))}
          </select>
          <select className="field" id="cheapest" data-i18n-label="groceries.cheapestAt">
            <Option value="" k="groceries.cheapestAny" />
            {STORES.map((s) => <Option key={s.name} value={s.name} k="groceries.cheapestIn" values={{ store: s.name }} />)}
          </select>
          <label className="check"><input type="checkbox" id="several" /><span><Text k="groceries.several" /></span></label>
          <input className="field" id="search" type="search" placeholder={t('groceries.search')} data-es-placeholder={inSpanish('groceries.search')} suppressHydrationWarning data-i18n-placeholder="groceries.search" data-i18n-label="groceries.search" />
          <span className="spacer" />
          <Drawn as="span" className="note" id="updated" draw={() => updatedMark(prices.updated)} />
        </div>

        <p className="failure" id="failure" role="alert" hidden />
        <Drawn as="section" className="grid stats" id="stats" draw={stats} />

        <section className="grid two">
          <div className="card">
            <div className="head"><h2><Text k="groceries.basketCost" /></h2><span className="spacer" /><button className="link" data-table="basket-table"><Text k="groceries.showTable" /></button></div>
            <div className="legend"><span><span className="dash" /><span><Text k="groceries.basketDetail" /></span></span></div>
            <div className="chart" id="basket" />
            <div className="wide-table" id="basket-table" hidden />
          </div>
          <div className="card">
            <div className="head"><h2><Text k="groceries.changesPerWeek" /></h2><span className="spacer" /><button className="link" data-table="weeks-table"><Text k="groceries.showTable" /></button></div>
            <div className="legend" id="weeks-legend">{STORES.map((s) => <span key={s.name}><span className={`dot ${s.cls}`} />{s.name}</span>)}</div>
            <div className="chart" id="weeks" />
            <div className="wide-table" id="weeks-table" hidden />
          </div>
        </section>

        <div className="toolbar">
          <div className="section"><Text k="groceries.products" /></div>
          <span className="spacer" />
          <select className="field" id="sort" data-i18n-label="groceries.sort">
            <Option value="gap" k="groceries.sortGap" />
            <Option value="change" k="groceries.sortChange" />
            <Option value="price" k="groceries.sortPrice" />
            <Option value="name" k="groceries.sortName" />
          </select>
        </div>
        <section className="grid products" id="products" />
      </main>

      <dialog id="detail">
        <button className="field close" id="close"><Text k="groceries.close" /></button>
        <h2 id="detail-name" />
        <p className="minor" id="detail-sub" />
        <ul className="offers" id="detail-offers" />
        <div className="chart" id="detail-chart" />
        <div className="wide-table" id="detail-table" />
      </dialog>

      <PagePaint />

      <Boot />
    </>
  );
}
