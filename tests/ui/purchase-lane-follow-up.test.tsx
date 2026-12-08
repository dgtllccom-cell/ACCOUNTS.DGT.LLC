import React, { useEffect } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({get:vi.fn(),post:vi.fn(),patch:vi.fn()}));
vi.mock("@/lib/api/client",()=>({apiGet:state.get,apiPost:state.post,apiPatch:state.patch}));
vi.mock("@/features/purchases/components/lane-payment-preview",()=>({LanePaymentPreview:({onReady}:any)=>{useEffect(()=>onReady(true),[onReady]);return <div>Reviewed original payment</div>;}}));
const language={lang:"en",dir:"ltr",isRtl:false,textStart:"text-left",textEnd:"text-right",t:(_k:string,f:string)=>f,tGlobal:(_k:string,f:string)=>f};
vi.mock("@/lib/i18n/use-erp-screen",()=>({useErpScreen:()=>language}));
import { PurchaseTransitLaneView } from "@/features/purchases/components/purchase-transit-lane-view";
const row={id:"11111111-1111-4111-8111-111111111111",source_type:"purchase_booking",source_id:"loading-1",purchase_order_id:"po-1",purchase_ref_no:"PO-1",loading_record_no:"LR-1",container_number:"C-1",loaded_quantity:200,remaining_quantity:0,lane_status:"loaded",lane_stock_qty:200};
beforeEach(()=>{vi.stubGlobal("React",React);state.get.mockReset().mockImplementation(async(url:string)=>url.includes("/lane?")?{rows:[row],summary:{loaded:1},laneStockQty:200}:url.includes("/lane/")?{load:row,events:[],expenses:[],canAct:true}:{countries:[]});state.post.mockReset().mockResolvedValue({});state.patch.mockReset();});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it("defaults a purchase loading to General Expenses and offers independent expense/tracking views",async()=>{
 render(<PurchaseTransitLaneView />);
 const menus=await screen.findAllByTestId("lane-actions");
 fireEvent.change(menus[0],{target:{value:"transfer"}});
 const type=await screen.findByTestId("tr-type") as HTMLSelectElement;
 expect(type.value).toBe("general_purchase_expenses");
 fireEvent.change(screen.getByTestId("tr-after-view"),{target:{value:"expenses"}});
 await waitFor(()=>expect((screen.getByTestId("tr-submit") as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(screen.getByTestId("tr-submit"));
 await waitFor(()=>expect(state.post).toHaveBeenCalledTimes(1));
 expect(state.post).toHaveBeenCalledWith("/api/erp/purchases/lane",expect.objectContaining({action:"transfer",ids:[row.id],transfer:expect.objectContaining({type:"general_purchase_expenses"})}));
 await waitFor(()=>expect(screen.getByRole("link",{name:"Tracking"}).getAttribute("href")).toContain(row.id));
 expect(screen.getByRole("link",{name:"Journal · Expenses"}).getAttribute("href")).toContain("purchaseOrderId=po-1");
 expect(state.patch).not.toHaveBeenCalled();
});
it("opens the original load detail from the single action menu without a write",async()=>{
 render(<PurchaseTransitLaneView />);
 fireEvent.change((await screen.findAllByTestId("lane-actions"))[0],{target:{value:"details"}});
 expect(await screen.findByTestId("lane-detail")).toBeTruthy();
 expect(state.post).not.toHaveBeenCalled(); expect(state.patch).not.toHaveBeenCalled();
});

it("opens General Expenses on the selected original bill and loading after one successful transfer",async()=>{
 render(<PurchaseTransitLaneView />);
 fireEvent.change((await screen.findAllByTestId("lane-actions"))[0],{target:{value:"transfer"}});
 await screen.findByTestId("tr-type");
 await waitFor(()=>expect((screen.getByTestId("tr-submit") as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(screen.getByTestId("tr-submit"));
 const link=await screen.findByRole("link",{name:"Open in Destination Module"});
 const url=new URL(link.getAttribute("href")!,"http://localhost");
 expect(Object.fromEntries(url.searchParams)).toEqual({orderNo:"PO-1",loadingRecordId:"loading-1"});
 expect(state.post).toHaveBeenCalledTimes(1);
});

const inbound = {
  id: "22222222-2222-4222-8222-222222222222", purchase_id: null, transfer_no: "GT-RECEIPT-DEST",
  bill_no: "DEV-LP-48", lot_ref: "LOT-DEV", goods_name: "Walnut", unit_name: "Cartons", quantity: 1000,
  source_warehouse: "Warehouse A", destination_warehouse: "Warehouse B", status: "in_transit",
  vehicle_no: "TRUCK-DEV", created_at: "2026-12-02T00:00:00Z", completed_at: null, in_transit_qty: 0,
  inbound_pending: true, can_receive: true, receiving_warehouse_id: "warehouse-b", dispatch_date: "2026-12-02",
};

it("confirms an authorized inbound receipt from the journal without a source bill link or a lane write", async () => {
  let received = false;
  state.get.mockImplementation(async (url: string) => url.includes("/lane?") ? {
    rows: [], summary: {}, laneStockQty: 0, warehouseTransfers: [received ? {
      ...inbound, status: "received", inbound_pending: false, can_receive: false,
    } : inbound],
  } : {});
  state.post.mockImplementation(async () => { received = true; return { received: true, replayed: false }; });
  render(<PurchaseTransitLaneView />);
  expect(await screen.findByText("Awaiting warehouse receipt")).toBeTruthy();
  expect(screen.queryByRole("link", { name: /DEV-LP-48/ })).toBeNull();
  fireEvent.click(screen.getByLabelText("Transfer actions"));
  fireEvent.click(screen.getByRole("button", { name: "Confirm unloading & receipt" }));
  expect(screen.queryByRole("button", { name: "Reverse Transfer" })).toBeNull();
  expect((screen.getByLabelText("Unloading date") as HTMLInputElement).min).toBe("2026-12-02");
  fireEvent.change(screen.getByLabelText("Unloading date"), { target: { value: "2026-12-03" } });
  fireEvent.change(screen.getByLabelText("Receipt date"), { target: { value: "2026-12-04" } });
  fireEvent.change(screen.getByLabelText("Unloading and receipt details"), { target: { value: "All stock verified at destination" } });
  fireEvent.click(screen.getByLabelText("I confirm the goods were unloaded and physically received at the destination."));
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(state.post).toHaveBeenCalledTimes(1));
  expect(state.post).toHaveBeenCalledWith(`/api/erp/goods-transfers/${inbound.id}`, {
    action: "receive", rack: "", unloading: {
      unloadingDate: "2026-12-03", receivedDate: "2026-12-04", details: "All stock verified at destination",
    },
  });
  expect(await screen.findByText("Receipt confirmed. Stock is now at the destination.")).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("Awaiting warehouse receipt")).toBeNull());
  expect(screen.queryByLabelText("Transfer actions")).toBeNull();
  expect(state.patch).not.toHaveBeenCalled();
});

it("gives a receiving read-only user no operational action", async () => {
  state.get.mockResolvedValue({ rows: [], summary: {}, laneStockQty: 0, warehouseTransfers: [{
    ...inbound, can_receive: false, receiving_warehouse_id: null, dispatch_date: null,
  }] });
  render(<PurchaseTransitLaneView />);
  expect(await screen.findByText("Awaiting warehouse receipt")).toBeTruthy();
  expect(screen.queryByLabelText("Transfer actions")).toBeNull();
  expect(screen.queryByRole("link", { name: /DEV-LP-48/ })).toBeNull();
  expect(state.post).not.toHaveBeenCalled();
});
