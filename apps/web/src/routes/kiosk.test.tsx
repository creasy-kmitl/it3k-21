import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { CheckinOutcome, EventItem, EventsApi, Participant, Person } from "@/lib/events";
import { fakeApis, fakeEventsApi } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { KioskPage } from "./kiosk.$eventId";

afterEach(cleanup);

const NOW = "2026-11-14T00:00:00.000Z";

const EVENT: EventItem & { canManage: boolean } = {
  id: "e-1",
  type: "sport",
  name: "ฟุตบอลรอบแรก",
  slug: null,
  description: null,
  content: null,
  startAt: new Date(Date.UTC(2026, 11, 5, 2)).toISOString(),
  endAt: new Date(Date.UTC(2026, 11, 5, 5)).toISOString(),
  venueId: null,
  thumbnailUrl: null,
  ticketsOpen: true,
  ticketCapacity: null,
  ticketCount: 0,
  createdBy: null,
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
  venue: null,
  institutions: ["kmitl"],
  divisions: [],
  ticketTypes: [],
  canManage: false,
};

const PERSON: Person = {
  userId: "u-1",
  name: "Somchai G",
  image: null,
  institution: "kmitl",
  studentId: "65070001",
  prefix: "นาย",
  firstName: "สมชาย",
  lastName: "ใจดี",
  nickname: "ชาย",
  divisions: [{ id: "d-1", name: "ฟุตบอล" }],
};

const participant = (overrides: Partial<Participant> = {}): Participant => ({
  ...PERSON,
  expected: true,
  hasTicket: true,
  tickets: [],
  checkins: [],
  checkin: null,
  ...overrides,
});

function setup(overrides: Partial<EventsApi> = {}, canCheckIn = true, eventId = "e-1") {
  const events = fakeEventsApi({
    get: async () => EVENT,
    participants: async () => ({
      items: [
        participant(),
        participant({
          userId: "u-2",
          checkin: { id: "c-1", at: NOW, method: "scan", forced: false, ticketId: "t-2" },
        }),
      ],
      canCheckIn,
      canUndo: false,
      canExport: false,
    }),
    ...overrides,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={fakeApis({ events })}>
        <KioskPage
          eventId={eventId}
          decoderFactory={() => Promise.reject(new Error("no camera"))}
        />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

const CODE = "a".repeat(32);
/** What the QR of someone's ticket holds. */
const TICKET = `it3k-t:${CODE}`;

async function scan(view: Awaited<ReturnType<typeof setup>>, code: string) {
  fireEvent.change(await view.findByLabelText("รหัสตั๋ว"), { target: { value: code } });
  fireEvent.submit(view.getByLabelText("รหัสตั๋ว").closest("form") as HTMLFormElement);
}

describe("/kiosk/$eventId", () => {
  test("shows the event, the count, and works without a camera", async () => {
    const view = await setup();
    expect(await view.findByText("ฟุตบอลรอบแรก")).toBeTruthy();
    expect(view.getByText("อุปกรณ์นี้ไม่มีกล้อง ใช้เครื่องสแกนหรือพิมพ์รหัสด้านล่าง")).toBeTruthy();
    await waitFor(() => expect(view.getByText("1")).toBeTruthy());
    expect(view.queryByRole("button", { name: "สลับกล้อง" })).toBeNull();
  });

  test("the last people in are listed, newest first", async () => {
    const came = (userId: string, firstName: string, at: string | null) =>
      participant({
        userId,
        firstName,
        checkin: at && { id: userId, at, method: "scan", forced: false, ticketId: null },
      } as Partial<Participant>);
    const view = await setup({
      participants: async () => ({
        items: [
          came("u-1", "หนึ่ง", "2026-12-05T02:00:00.000Z"),
          came("u-2", "สอง", "2026-12-05T02:10:00.000Z"),
          came("u-3", "สาม", null),
        ],
        canCheckIn: true,
        canUndo: false,
        canExport: false,
      }),
    });
    await view.findByRole("heading", { name: "เช็คอินล่าสุด" });
    expect(view.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "นายสอง ใจดี09:10",
      "นายหนึ่ง ใจดี09:00",
    ]);
  });

  test("a scanned code checks in and fills the screen with the person", async () => {
    const calls: unknown[] = [];
    const view = await setup({
      checkIn: async (id, json) => {
        calls.push([id, json]);
        return {
          code: "checked-in",
          person: PERSON,
          checkinId: "c-9",
          checkedInAt: NOW,
          forced: false,
          ticket: null,
        };
      },
    });
    await scan(view, ` ${TICKET} `);
    expect(await view.findByRole("alertdialog", { name: "เช็คอินสำเร็จ" })).toBeTruthy();
    expect(view.getByText("นายสมชาย ใจดี (ชาย)")).toBeTruthy();
    expect(view.getByText("สจล. · 65070001 · ฟุตบอล")).toBeTruthy();
    expect(calls).toEqual([["e-1", { ticketCode: CODE, method: "scan" }]]);

    // The same badge again right away is ignored.
    fireEvent.click(view.getByRole("alertdialog"));
    await scan(view, TICKET);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toHaveLength(1);
  });

  test("opened by slug, it checks in by the event's id", async () => {
    const asked: string[] = [];
    const calls: unknown[] = [];
    const view = await setup(
      {
        get: async (ref) => {
          asked.push(ref);
          return { ...EVENT, slug: "football-r1" };
        },
        checkIn: async (id, json) => {
          calls.push([id, json]);
          return {
            code: "checked-in",
            person: PERSON,
            checkinId: "c-9",
            checkedInAt: NOW,
            forced: false,
            ticket: null,
          };
        },
      },
      true,
      "football-r1",
    );
    expect(await view.findByText("ฟุตบอลรอบแรก")).toBeTruthy();
    expect(asked).toEqual(["football-r1"]);
    expect(view.getByRole("button", { name: "ออก" }).getAttribute("href")).toBe(
      "/staff/events/football-r1",
    );
    await scan(view, TICKET);
    await waitFor(() => expect(calls).toEqual([["e-1", { ticketCode: CODE, method: "scan" }]]));
  });

  test("an account id is refused: at a kiosk people check themselves in", async () => {
    const calls: unknown[] = [];
    const view = await setup({
      checkIn: async (id, json) => {
        calls.push([id, json]);
        throw new Error("not reached");
      },
    });
    await scan(view, "u-1");
    expect(
      await view.findByRole("alertdialog", { name: "ใช้ QR ในหน้าตั๋วของฉันเพื่อเช็คอิน" }),
    ).toBeTruthy();
    expect(calls).toEqual([]);
  });

  test("someone with a ticket to another event waits for a manager to let them in", async () => {
    const calls: unknown[] = [];
    const view = await setup({
      checkIn: async (_, json): Promise<CheckinOutcome> => {
        calls.push(json);
        return json.force
          ? {
              code: "checked-in",
              person: PERSON,
              checkinId: "c-9",
              checkedInAt: NOW,
              forced: true,
              ticket: null,
            }
          : {
              code: "wrong-event",
              person: PERSON,
              canForce: true,
              message: "ตั๋วนี้เป็นของกิจกรรมอื่น (พิธีเปิด)",
              otherEvent: { id: "e-2", name: "พิธีเปิด" },
            };
      },
    });
    await scan(view, TICKET);
    expect(
      await view.findByRole("alertdialog", { name: "ตั๋วนี้เป็นของกิจกรรมอื่น (พิธีเปิด)" }),
    ).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "เช็คอินโดยไม่มีตั๋ว" }));
    expect(await view.findByRole("alertdialog", { name: "เช็คอินแล้ว (บังคับ)" })).toBeTruthy();
    expect(calls).toEqual([
      { ticketCode: CODE, method: "scan" },
      { userId: "u-1", force: true, method: "manual" },
    ]);
  });

  test("a ticket to another event says so", async () => {
    const view = await setup({
      checkIn: async (): Promise<CheckinOutcome> => ({
        code: "wrong-event",
        person: PERSON,
        canForce: false,
        message: "ตั๋วนี้เป็นของกิจกรรมอื่น (พิธีเปิด)",
        otherEvent: { id: "e-2", name: "พิธีเปิด" },
      }),
    });
    await scan(view, `it3k-t:${"b".repeat(32)}`);
    expect(
      await view.findByRole("alertdialog", { name: "ตั๋วนี้เป็นของกิจกรรมอื่น (พิธีเปิด)" }),
    ).toBeTruthy();
    expect(view.queryByRole("button", { name: "เช็คอินโดยไม่มีตั๋ว" })).toBeNull();
  });

  test("a duplicate shows when it was checked in", async () => {
    const view = await setup({
      checkIn: async (): Promise<CheckinOutcome> => ({
        code: "duplicate",
        person: PERSON,
        checkedInAt: new Date(Date.UTC(2026, 11, 5, 2, 15)).toISOString(),
        message: "ใช้ตั๋วครบทุกใบแล้ว",
        ticket: null,
      }),
    });
    await scan(view, TICKET);
    expect(await view.findByRole("alertdialog", { name: "เช็คอินไปแล้วเมื่อ 09:15" })).toBeTruthy();
  });

  test("someone with several tickets sees which one was used", async () => {
    const view = await setup({
      checkIn: async (): Promise<CheckinOutcome> => ({
        code: "checked-in",
        person: PERSON,
        checkinId: "c-9",
        checkedInAt: NOW,
        forced: false,
        ticket: { id: "t-2", typeName: "แฟนคลับ", index: 2, total: 3 },
      }),
    });
    await scan(view, TICKET);
    expect(await view.findByRole("alertdialog", { name: "เช็คอินสำเร็จ" })).toBeTruthy();
    expect(view.getByText("แฟนคลับ · ใบที่ 2/3")).toBeTruthy();
  });

  test("an account without kiosk rights is told so", async () => {
    const view = await setup({}, false);
    expect(await view.findByText("บัญชีนี้ไม่มีสิทธิ์ใช้ Kiosk เช็คอิน")).toBeTruthy();
  });
});
