// Test-only: renders UI with a fresh, non-retrying QueryClient, plus a fake
// leadership API whose methods fail loudly unless a test provides them.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RouteComponent } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { ApiProvider, type Apis } from "@/lib/api-context";
import type { CalendarApi, CalendarItem } from "@/lib/calendar";
import type { LeadershipApi, LeadershipPage, LeadershipSummary } from "@/lib/leadership";
import type { LinksApi, ShortLink } from "@/lib/links";
import type { QrPresetsApi } from "@/lib/qr-presets";
import type { SportsApi } from "@/lib/sports";
import type { SportRulesApi } from "@/lib/sport-rules";
import type { RegistrationsApi } from "@/lib/registrations";
import type { AthletesApi } from "@/lib/athletes";
import type { EventsApi } from "@/lib/events";
import type { VenuesApi } from "@/lib/venues";
import type { EmailsApi } from "@/lib/emails";
import type { TicketsApi } from "@/lib/tickets";
import type { UsersApi } from "@/lib/users";
import type { InvitationsApi } from "@/lib/invitations";

/** Narrows a value a test expects to exist, failing loudly when it does not. */
export function defined<T>(value: T | null | undefined, what = "value"): T {
  if (value === null || value === undefined) throw new Error(`Expected ${what} to exist`);
  return value;
}

export function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return { ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>), client };
}

/** Opens a select from its trigger and picks the option with this label. */
export async function choose(trigger: HTMLElement, option: string) {
  // A select fed by a request stays disabled (aria-busy) until its choices load.
  await waitFor(() => {
    if (trigger.getAttribute("aria-busy") === "true") throw new Error("choices still loading");
  });
  fireEvent.click(trigger);
  const item = await screen.findByRole("option", { name: option });
  // Base UI ignores mouse clicks that did not start on the item.
  fireEvent.pointerDown(item, { pointerType: "mouse" });
  fireEvent.click(item);
}

function unexpected(name: string) {
  return () => Promise.reject(new Error(`Unexpected call to ${name}`));
}

/**
 * A fake of any API client: methods a test passes in answer, every other one
 * fails loudly. Clients that grow new methods need no change here.
 */
export function loudFake<T extends object>(name: string, overrides: Partial<T> = {}): T {
  return new Proxy(overrides as T, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol" || prop === "then") return Reflect.get(target, prop, receiver);
      if (prop in target) return Reflect.get(target, prop, receiver);
      return unexpected(`${name}.${prop}`);
    },
  });
}

export function fakeUsersApi(overrides: Partial<UsersApi> = {}): UsersApi {
  return {
    me: unexpected("me"),
    list: unexpected("list"),
    assign: unexpected("assign"),
    setAdmin: unexpected("setAdmin"),
    setStorage: unexpected("setStorage"),
    setInstitution: unexpected("setInstitution"),
    ...overrides,
  };
}

/** Every API client as a fake; each fails loudly unless a test provides it. */
export function fakeApis(
  apis: Partial<Omit<Apis, "files">> & { files?: Partial<Apis["files"]> } = {},
): Apis {
  return {
    leadership: apis.leadership ?? fakeApi(),
    users: apis.users ?? fakeUsersApi(),
    calendar: apis.calendar ?? fakeCalendarApi(),
    links: apis.links ?? fakeLinksApi(),
    qrPresets: apis.qrPresets ?? fakeQrPresetsApi(),
    profile: apis.profile ?? {
      discord: unexpected("profile.discord"),
      me: unexpected("profile.me"),
      saveDraft: unexpected("profile.saveDraft"),
      submit: unexpected("profile.submit"),
    },
    files: {
      list: unexpected("files.list"),
      remove: unexpected("files.remove"),
      upload: unexpected("files.upload"),
      setAccess: unexpected("files.setAccess"),
      ...apis.files,
    },
    sports: apis.sports ?? fakeSportsApi(),
    sportRules: apis.sportRules ?? fakeSportRulesApi(),
    registrations: apis.registrations ?? fakeRegistrationsApi(),
    athletes: apis.athletes ?? fakeAthletesApi(),
    venues: apis.venues ?? fakeVenuesApi(),
    events: apis.events ?? fakeEventsApi(),
    tickets: apis.tickets ?? fakeTicketsApi(),
    emails: apis.emails ?? fakeEmailsApi(),
    invitations: apis.invitations ?? fakeInvitationsApi(),
    competitionDivisions: apis.competitionDivisions ?? loudFake("competitionDivisions"),
    competitionTeams: apis.competitionTeams ?? loudFake("competitionTeams"),
    competitionMatches: apis.competitionMatches ?? loudFake("competitionMatches"),
    competitionScores: apis.competitionScores ?? loudFake("competitionScores"),
    competitionCheckins: apis.competitionCheckins ?? loudFake("competitionCheckins"),
    publicCompetition: apis.publicCompetition ?? loudFake("publicCompetition"),
    publicVenues: apis.publicVenues ?? loudFake("publicVenues"),
    botTokens: apis.botTokens ?? loudFake("botTokens"),
    pageSwitches: apis.pageSwitches ?? loudFake("pageSwitches"),
    staffNotices: apis.staffNotices ?? loudFake("staffNotices"),
    kioskLock: apis.kioskLock ?? loudFake("kioskLock"),
  };
}

export function fakeInvitationsApi(overrides: Partial<InvitationsApi> = {}): InvitationsApi {
  return {
    list: unexpected("invitations.list"),
    create: unexpected("invitations.create"),
    resend: unexpected("invitations.resend"),
    revoke: unexpected("invitations.revoke"),
    ...overrides,
  };
}

export function fakeEmailsApi(overrides: Partial<EmailsApi> = {}): EmailsApi {
  return {
    audiences: unexpected("emails.audiences"),
    recipients: unexpected("emails.recipients"),
    preview: unexpected("emails.preview"),
    send: unexpected("emails.send"),
    history: unexpected("emails.history"),
    ...overrides,
  };
}

export function fakeTicketsApi(overrides: Partial<TicketsApi> = {}): TicketsApi {
  return {
    mine: unexpected("tickets.mine"),
    openEvents: unexpected("tickets.openEvents"),
    event: unexpected("tickets.event"),
    ticketsFor: unexpected("tickets.ticketsFor"),
    claim: unexpected("tickets.claim"),
    cancel: unexpected("tickets.cancel"),
    ...overrides,
  };
}

export function fakeRegistrationsApi(overrides: Partial<RegistrationsApi> = {}): RegistrationsApi {
  return {
    me: unexpected("registrations.me"),
    checkinCode: unexpected("registrations.checkinCode"),
    register: unexpected("registrations.register"),
    update: unexpected("registrations.update"),
    withdraw: unexpected("registrations.withdraw"),
    linkDiscord: unexpected("registrations.linkDiscord"),
    unlinkDiscord: unexpected("registrations.unlinkDiscord"),
    ...overrides,
  };
}

export function fakeAthletesApi(overrides: Partial<AthletesApi> = {}): AthletesApi {
  return {
    list: unexpected("athletes.list"),
    names: unexpected("athletes.names"),
    exportAll: unexpected("athletes.exportAll"),
    review: unexpected("athletes.review"),
    edit: unexpected("athletes.edit"),
    ...overrides,
  };
}

export function fakeVenuesApi(overrides: Partial<VenuesApi> = {}): VenuesApi {
  return {
    list: unexpected("venues.list"),
    create: unexpected("venues.create"),
    update: unexpected("venues.update"),
    remove: unexpected("venues.remove"),
    createCategory: unexpected("venues.createCategory"),
    updateCategory: unexpected("venues.updateCategory"),
    removeCategory: unexpected("venues.removeCategory"),
    orderCategories: unexpected("venues.orderCategories"),
    ...overrides,
  };
}

export function fakeEventsApi(overrides: Partial<EventsApi> = {}): EventsApi {
  return {
    list: unexpected("events.list"),
    get: unexpected("events.get"),
    create: unexpected("events.create"),
    update: unexpected("events.update"),
    remove: unexpected("events.remove"),
    participants: unexpected("events.participants"),
    checkIn: unexpected("events.checkIn"),
    undoCheckIn: unexpected("events.undoCheckIn"),
    ...overrides,
  };
}

export function fakeSportsApi(overrides: Partial<SportsApi> = {}): SportsApi {
  return {
    list: unexpected("sports.list"),
    create: unexpected("sports.create"),
    update: unexpected("sports.update"),
    remove: unexpected("sports.remove"),
    createDivision: unexpected("sports.createDivision"),
    updateDivision: unexpected("sports.updateDivision"),
    removeDivision: unexpected("sports.removeDivision"),
    ...overrides,
  };
}

export function fakeSportRulesApi(overrides: Partial<SportRulesApi> = {}): SportRulesApi {
  return {
    sport: unexpected("sportRules.sport"),
    division: unexpected("sportRules.division"),
    saveSport: unexpected("sportRules.saveSport"),
    saveDivision: unexpected("sportRules.saveDivision"),
    ...overrides,
  };
}

/** Renders a file route's page with fake API clients in place of the real ones. */
export function renderRoute(
  route: { options: { component?: RouteComponent } },
  apis: Partial<Apis> = {},
) {
  const Page = route.options.component;
  if (!Page) throw new Error("Route has no component");
  return renderWithQuery(
    <ApiProvider value={fakeApis(apis)}>
      <Page />
    </ApiProvider>,
  );
}

export function fakeApi(overrides: Partial<LeadershipApi> = {}): LeadershipApi {
  return {
    list: unexpected("list"),
    get: unexpected("get"),
    departments: async () => [
      { id: "d-art", name: "Art", icon: "palette", color: "rose" },
      { id: "d-tech", name: "Tech/Live", icon: "monitor-play", color: "indigo" },
    ],
    users: unexpected("users"),
    create: unexpected("create"),
    update: unexpected("update"),
    remove: unexpected("remove"),
    reveal: unexpected("reveal"),
    ...overrides,
  };
}

export function summary(overrides: Partial<LeadershipSummary> = {}): LeadershipSummary {
  return {
    id: crypto.randomUUID(),
    departmentId: "d-art",
    departmentName: "Art",
    role: "head",
    userId: null,
    name: "Arthit",
    nickname: null,
    displayName: "Arthit",
    canEdit: false,
    canDelete: false,
    canReveal: true,
    ...overrides,
  };
}

export function page(items: LeadershipSummary[], overrides: Partial<LeadershipPage> = {}) {
  return { items, page: 1, hasMore: false, canCreate: false, ...overrides };
}

export function fakeCalendarApi(overrides: Partial<CalendarApi> = {}): CalendarApi {
  return {
    list: unexpected("calendar.list"),
    get: unexpected("calendar.get"),
    people: async () => ({
      items: [{ id: "u-art", name: "Art Staff", departmentName: "Art" }],
    }),
    create: unexpected("calendar.create"),
    update: unexpected("calendar.update"),
    remove: unexpected("calendar.remove"),
    notifications: async () => ({ items: [], unread: 0, nextCursor: null }),
    markRead: unexpected("calendar.markRead"),
    ...overrides,
  };
}

// 2026-10-10 13:00 Bangkok time.
export const CALENDAR_NOW = Date.UTC(2026, 9, 10, 6);

export const ART_DEPARTMENT = { id: "d-art", name: "Art", icon: "palette", color: "rose" } as const;

export function calendarItem(overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    id: crypto.randomUUID(),
    department: ART_DEPARTMENT,
    collaborators: [],
    title: "ประชุมออกแบบฉาก",
    status: "confirmed",
    startAt: CALENDAR_NOW + 60 * 60 * 1000,
    endAt: CALENDAR_NOW + 3 * 60 * 60 * 1000,
    timezone: "Asia/Bangkok",
    venue: null,
    notes: null,
    owner: { id: "u-art", name: "Art Staff" },
    version: 1,
    updatedAt: CALENDAR_NOW,
    canEdit: true,
    ...overrides,
  };
}

export function fakeLinksApi(overrides: Partial<LinksApi> = {}): LinksApi {
  return {
    list: unexpected("links.list"),
    get: unexpected("links.get"),
    create: unexpected("links.create"),
    bulk: unexpected("links.bulk"),
    visits: unexpected("links.visits"),
    update: unexpected("links.update"),
    ...overrides,
  };
}

export function shortLink(overrides: Partial<ShortLink> = {}): ShortLink {
  const slug = overrides.slug ?? "register";
  return {
    id: crypto.randomUUID(),
    slug,
    title: "ลงทะเบียนนักกีฬา",
    destination: "https://forms.example.com/register",
    fallbackUrl: null,
    tags: [],
    hasPassword: false,
    enabled: true,
    expiresAt: null,
    state: "active",
    shortUrl: `https://it3k.test/l/${slug}`,
    qrUrl: `https://it3k.test/l/${slug}?qr`,
    owner: { id: "u-art", name: "Art Staff" },
    visits: { qr: 0, link: 0 },
    version: 1,
    createdAt: CALENDAR_NOW,
    updatedAt: CALENDAR_NOW,
    canEdit: true,
    ...overrides,
  };
}

export function fakeQrPresetsApi(overrides: Partial<QrPresetsApi> = {}): QrPresetsApi {
  return {
    list: async () => ({ items: [], canCreate: true }),
    create: unexpected("qrPresets.create"),
    update: unexpected("qrPresets.update"),
    remove: unexpected("qrPresets.remove"),
    ...overrides,
  };
}
