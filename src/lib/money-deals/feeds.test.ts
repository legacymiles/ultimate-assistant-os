import { describe, expect, it } from "vitest";
import { countySlug, hudCountyEntity, milesBetween, parseArcgisSearch, parseFccArea, parseFemaFlood, parseGsaLots, parseHudFmr, parseZippopotam, pickSurplus, rentFor } from "./feeds";

// Shapes copied from the real answers on 2026-12-27, trimmed.
const zippo = { "post code": "44108", country: "United States", places: [{ "place name": "Cleveland", longitude: "-81.609", latitude: "41.5349", state: "Ohio", "state abbreviation": "OH" }] };
const fcc = { results: [{ county_fips: "39035", county_name: "Cuyahoga County", state_code: "OH" }] };
const gsa = {
  Results: [
    { saleNo: "3-1-QSC-I-27-118", lotNo: "001", aucEndDt: "2026-12-29", itemName: "Securall hazardous liquid storage cabinet", propertyCity: "Manhattan", propertyState: "KS", propertyZip: "66502", auctionStatus: "Active", biddersCount: 2, highBidAmount: 61, agencyName: "Corps of Engineers, Civil", itemDescURL: "https://www.gsaauctions.gov/auctions/preview/385623", imageURL: "https://www.ppms.gov/gw/auction/ppms/api/v1/auction/image/31QSCI27118001.jpg" },
    { saleNo: "7-2", lotNo: "004", aucEndDt: "2027-01-03", itemName: "2012 White Heavy Duty Tandem Axle End dump Semi-Trailer", propertyCity: "Albuquerque", propertyState: "NM", propertyZip: "87106", auctionStatus: "Active", biddersCount: 9, highBidAmount: 18052, agencyName: "Bureau of Reclamation", itemDescURL: "https://www.gsaauctions.gov/auctions/preview/1", imageURL: null },
    { saleNo: "x", lotNo: "1", itemName: "Closed lot", auctionStatus: "Closed", itemDescURL: "https://www.gsaauctions.gov/auctions/preview/2" },
    { saleNo: "y", lotNo: "1", itemName: "", itemDescURL: "https://x" },
  ],
};

describe("feeds", () => {
  it("reads a zip and its county", () => {
    expect(parseZippopotam(zippo)).toEqual({ zip: "44108", city: "Cleveland", state: "OH", stateName: "ohio", lat: 41.5349, lng: -81.609 });
    expect(parseZippopotam({})).toBeNull();
    expect(parseFccArea(fcc)).toEqual({ county: "Cuyahoga", countyFips: "39035" });
    expect(countySlug("Miami-Dade")).toBe("miamidade");
    expect(countySlug("St. Lucie")).toBe("stlucie");
  });

  it("reads federal surplus lots and drops closed or broken ones", () => {
    const lots = parseGsaLots(gsa);
    expect(lots).toHaveLength(2);
    expect(lots[1]).toMatchObject({ bid: 18052, state: "NM", bidders: 9, image: null });
    // A trailer outranks a cabinet; a state filter narrows it.
    expect(pickSurplus(lots)[0].title).toMatch(/Semi-Trailer/);
    expect(pickSurplus(lots, { state: "ks" })).toHaveLength(1);
    expect(pickSurplus(lots, { q: "dump trailer" })).toHaveLength(1);
    expect(parseGsaLots(null)).toEqual([]);
  });

  it("reads county map layers", () => {
    const layers = parseArcgisSearch({ results: [{ id: "61884fd0", title: "Vacant Parcels in Cuyahoga County", owner: "lleveto_CountyPlanning", type: "Feature Service", url: "https://services.arcgis.com/x/FeatureServer", modified: 1788376316000 }, { title: "no id" }] });
    expect(layers).toHaveLength(1);
    expect(layers[0].page).toBe("https://www.arcgis.com/home/item.html?id=61884fd0");
    expect(layers[0].modified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("says the flood risk in plain words", () => {
    expect(parseFemaFlood({ features: [{ attributes: { FLD_ZONE: "AE" } }] }).highRisk).toBe(true);
    expect(parseFemaFlood({ features: [{ attributes: { FLD_ZONE: "X", ZONE_SUBTY: "AREA OF MINIMAL FLOOD HAZARD" } }] })).toMatchObject({ zone: "X", highRisk: false });
    expect(parseFemaFlood({ features: [] }).zone).toBeNull();
  });

  it("reads HUD fair market rent, preferring the zip's own row", () => {
    expect(hudCountyEntity("39035")).toBe("3903599999");
    expect(hudCountyEntity("abc")).toBeNull();
    const area = { data: { year: "2026", area_name: "Cleveland-Elyria, OH MSA", basicdata: { Efficiency: 780, "One-Bedroom": 890, "Two-Bedroom": 1110, "Three-Bedroom": 1400, "Four-Bedroom": 1560 } } };
    const fr = parseHudFmr(area, "44108")!;
    expect(fr.level).toBe("area");
    expect(rentFor(fr, 3)).toBe(1400);
    expect(rentFor(fr, 7)).toBe(1560);
    const safmr = { data: { year: "2026", basicdata: [{ zip_code: "MSA level", Efficiency: 1, "One-Bedroom": 2, "Two-Bedroom": 3, "Three-Bedroom": 4, "Four-Bedroom": 5 }, { zip_code: "44108", Efficiency: 700, "One-Bedroom": 800, "Two-Bedroom": 1000, "Three-Bedroom": 1290, "Four-Bedroom": 1450 }] } };
    expect(parseHudFmr(safmr, "44108")).toMatchObject({ level: "zip", byBeds: [700, 800, 1000, 1290, 1450] });
    expect(parseHudFmr(safmr, "99999")!.byBeds[3]).toBe(4);
    expect(parseHudFmr({}, "1")).toBeNull();
  });

  it("measures miles", () => {
    expect(Math.round(milesBetween({ lat: 41.4993, lng: -81.6944 }, { lat: 39.9612, lng: -82.9988 }))).toBe(126); // Cleveland → Columbus
  });
});
