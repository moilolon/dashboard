import type { Metadata } from 'next';
import Boot from '@/components/Boot';

// The title is in English; the page puts it in the language of the visitor
export const metadata: Metadata = { title: 'Groceries · Dashboards' };

export default function Groceries() {
  return (
    <>
      <aside id="menu" className="menu" />

      <main className="page">
        <div className="toolbar">
          <div className="button-group" id="period" role="group" data-i18n-label="groceries.period">
            <button data-days="30" data-i18n="groceries.days30">30 days</button>
            <button data-days="90" className="current" data-i18n="groceries.days90">90 days</button>
            <button data-days="365" data-i18n="groceries.year">1 year</button>
            <button data-days="0" data-i18n="groceries.all">All</button>
          </div>
          <div className="button-group" id="store" role="group" data-i18n-label="groceries.store">
            <button data-store="" className="current" data-i18n="groceries.all">All</button>
          </div>
          <select className="field" id="category" data-i18n-label="groceries.category"><option value="" data-i18n="groceries.allCategories">All categories</option></select>
          <select className="field" id="cheapest" data-i18n-label="groceries.cheapestAt"><option value="" data-i18n="groceries.cheapestAny">Cheapest at any store</option></select>
          <label className="check"><input type="checkbox" id="several" /><span data-i18n="groceries.several">In several stores</span></label>
          <input className="field" id="search" type="search" data-i18n-placeholder="groceries.search" data-i18n-label="groceries.search" />
          <span className="spacer" />
          <span className="note" id="updated" />
        </div>

        <section className="grid stats" id="stats" />

        <section className="grid two">
          <div className="card">
            <div className="head"><h2 data-i18n="groceries.basketCost">Basket cost</h2><span className="spacer" /><button className="link" data-table="basket-table" data-i18n="groceries.showTable">Show table</button></div>
            <div className="legend"><span><span className="dash" /><span data-i18n="groceries.basketDetail">each product at its cheapest store</span></span></div>
            <div className="chart" id="basket" />
            <div className="wide-table" id="basket-table" hidden />
          </div>
          <div className="card">
            <div className="head"><h2 data-i18n="groceries.changesPerWeek">Price changes per week</h2><span className="spacer" /><button className="link" data-table="weeks-table" data-i18n="groceries.showTable">Show table</button></div>
            <div className="legend" id="weeks-legend" />
            <div className="chart" id="weeks" />
            <div className="wide-table" id="weeks-table" hidden />
          </div>
        </section>

        <div className="toolbar">
          <div className="section" data-i18n="groceries.products">Products</div>
          <span className="spacer" />
          <select className="field" id="sort" data-i18n-label="groceries.sort">
            <option value="gap" data-i18n="groceries.sortGap">Biggest difference between stores</option>
            <option value="change" data-i18n="groceries.sortChange">Biggest change in the period</option>
            <option value="price" data-i18n="groceries.sortPrice">Cheapest first</option>
            <option value="name" data-i18n="groceries.sortName">By name</option>
          </select>
        </div>
        <section className="grid products" id="products" />
      </main>

      <dialog id="detail">
        <button className="field close" id="close" data-i18n="groceries.close">Close</button>
        <h2 id="detail-name" />
        <p className="minor" id="detail-sub" />
        <ul className="offers" id="detail-offers" />
        <div className="chart" id="detail-chart" />
        <div className="wide-table" id="detail-table" />
      </dialog>

      <Boot page="groceries" />
    </>
  );
}
