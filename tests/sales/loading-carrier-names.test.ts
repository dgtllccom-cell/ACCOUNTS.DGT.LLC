import { describe, expect, it } from "vitest";
import { carrierKeyOf, carrierNameOf } from "@/lib/loading/carrier-name";
import { containerPayload, copyShipping, emptyContainer, emptyStep1, validateStep1 } from "@/lib/sales/load-details-model";
import { loadContainerSchema } from "@/lib/sales/loading-workflow";

const A = "11111111-1111-4111-8111-111111111111", C = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const filled = { ...emptyStep1(), loadingDate: "2027-01-01", vessel: "MSC Anna", voyage: "024E", shippingLine: "MSC", bl: "N-1", aircraftName: "Boeing 777F", flight: "EK-601", trainName: "Cargo 12", truckName: "Hino", vehicle: "T-8492" };
const box = { ...emptyContainer(0), quantity: "10", containerNo: "CAAU8020851", seal: "S", gross: "11", tare: "1", net: "10" };

describe("owner 1-Jan-2027: each way of going has its own name", () => {
  it("vessel by sea, aircraft by air, train by rail, truck by road", () => {
    expect(["By Sea", "By Air", "By Train", "By Rail", "By Road", ""].map(carrierKeyOf)).toEqual(["vessel", "aircraft", "train", "train", "truck", "vessel"]);
    expect(carrierNameOf("By Road", { truckName: "Hino", vesselName: "MSC" })).toBe("Hino");
    expect(carrierNameOf("By Rail", {}, "RW-1")).toBe("RW-1"); // an old entry keeps what it showed
  });
  it("a loading keeps only the names of its own way, and comes back to the form on Edit", () => {
    const of = (transportMode: "By Sea" | "By Air" | "By Train" | "By Road") => containerPayload({ ...filled, transportMode }, box);
    expect(of("By Sea")).toMatchObject({ vessel: "MSC Anna", voyage: "024E", shippingLine: "MSC", aircraftName: "", truckName: "" });
    expect(of("By Air")).toMatchObject({ vessel: "", voyage: "", shippingLine: "", aircraftName: "Boeing 777F", flight: "EK-601", awb: "N-1" });
    expect(of("By Train")).toMatchObject({ vessel: "", trainName: "Cargo 12", rail: "N-1" });
    expect(of("By Road")).toMatchObject({ vessel: "", truckName: "Hino", vehicle: "T-8492" });
    const saved = loadContainerSchema.parse(of("By Train"));
    expect(copyShipping(saved as never, "2027-01-01")).toMatchObject({ transportMode: "By Train", trainName: "Cargo 12", vessel: "" });
    expect(validateStep1({ ...filled, transportMode: "By Train" }).some((i) => i.field === "transportMode" || i.field === "vessel")).toBe(false);
  });
  it("writes the chosen companies under the names every paper reads; an old typed name stays until it is replaced", () => {
    const importer = { accountId: A, accountNo: "1", accountName: "Haji", companyId: C, companyName: "Haji Trading" };
    const old = copyShipping({ consignee: "Typed Importer", shipper: "Typed Exporter" }, "2027-01-01");
    const p = loadContainerSchema.parse(containerPayload({ ...filled, ...old, loadingDate: "2027-01-01", transportMode: "By Road", partyLinks: { importer } }, box));
    expect(p.parties).toMatchObject({ consignee: "Haji Trading", shipper: "Typed Exporter" });
    expect(copyShipping({ ...p, ...p.parties } as never, "2027-01-01")).toMatchObject({ partyLinks: { importer, exporter: null }, oldParties: { consignee: "", shipper: "Typed Exporter" } });
  });
});
