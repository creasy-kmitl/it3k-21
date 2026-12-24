// The preview pictures' look: the CI's stage, silver and blood lettering, in
// landscape. Drawn by Takumi (lib/og-image.ts), which lays out a subset of
// CSS, so styles are inline and pictures are named, not addressed.
import type { CSSProperties, ReactNode } from "react";

import type { PreviewCard } from "./public-pages";
import type { RankingBoard, Story, TableStory, VersusBoard } from "./story";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** Static files every card may use, by their path on this site. */
export const STAGE = "/brand/stage.webp";
export const FIGURE = "/brand/figure-standing.svg";
/** The name a card's cover goes by; its address is the caller's business. */
export const COVER = "cover";

// The CI's tokens and lettering, as in index.css.
const INK = "#0b0b0b";
const BONE = "#ececec";
const SCARLET = "#c00000";
const bone = (alpha: number) => `rgba(236, 236, 236, ${alpha})`;
const ink = (alpha: number) => `rgba(11, 11, 11, ${alpha})`;
const MARGIN = 64;

const lettering = (gradient: string): CSSProperties => ({
  backgroundImage: gradient,
  backgroundClip: "text",
  color: "transparent",
  // The gradient paints inside the box: room for Thai tone marks and lower vowels.
  paddingTop: "0.25em",
  paddingBottom: "0.25em",
  marginTop: "-0.25em",
  marginBottom: "-0.25em",
});
const SILVER = lettering("linear-gradient(180deg, #f5f5f5 0%, #b3b3b3 55%, #6f6f6f 100%)");
const BLOOD = lettering("linear-gradient(180deg, #e01512 0%, #a00806 70%, #6b0503 100%)");

const TONES = {
  upcoming: bone(0.16),
  live: SCARLET,
  paused: "#92600a",
  finished: "#315635",
  off: bone(0.16),
} as const;

const words = new Intl.Segmenter("th", { granularity: "word" });

/** Thai has no spaces between words, so mark where a line may break. */
const breakable = (text: string) =>
  Array.from(words.segment(text), ({ segment }) => segment).join("\u200b");

function Lines({ text, max, style }: { text: string; max: number; style: CSSProperties }) {
  return (
    <div style={{ display: "block", lineClamp: max, overflow: "hidden", ...style }}>
      {breakable(text)}
    </div>
  );
}

function Chip({ children, background = bone(0.16) }: { children: string; background?: string }) {
  return (
    <div
      style={{
        display: "flex",
        padding: "6px 20px",
        borderRadius: 999,
        background,
        fontSize: 28,
        lineHeight: 1.4,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </div>
  );
}

function Crest({ logo, size }: { logo: string | null; size: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: 999,
        background: logo ? "#ffffff" : bone(0.12),
      }}
    >
      {logo && (
        <img src={logo} style={{ width: "82%", height: "82%", objectFit: "contain" }} alt="" />
      )}
    </div>
  );
}

function Masthead() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
      <div style={{ width: 8, height: 40, background: SCARLET }} />
      <div style={{ fontSize: 34, letterSpacing: "0.3em", lineHeight: 1.2, ...SILVER }}>
        IT3K THE 21ST
      </div>
    </div>
  );
}

/** The stage, with the card's cover or the CI's silhouette on its right. */
function Backdrop({ cover, centred }: { cover: boolean; centred: boolean }) {
  const layer: CSSProperties = { position: "absolute", top: 0, left: 0 };
  const full: CSSProperties = { ...layer, width: CARD_WIDTH, height: CARD_HEIGHT };
  const pictureLeft = centred ? 0 : 560;
  return (
    <div style={full}>
      <img src={STAGE} style={{ ...full, objectFit: "cover", objectPosition: "bottom" }} alt="" />
      <div
        style={{
          ...full,
          background: `linear-gradient(to bottom, ${INK} 5%, ${ink(0.35)} 60%, ${INK})`,
        }}
      />
      {cover ? (
        <>
          <img
            src={COVER}
            style={{
              ...layer,
              left: pictureLeft,
              width: CARD_WIDTH - pictureLeft,
              height: CARD_HEIGHT,
              objectFit: "cover",
            }}
            alt=""
          />
          <div
            style={{
              ...full,
              background: centred
                ? ink(0.78)
                : `linear-gradient(to right, ${INK} 47%, ${ink(0.55)} 68%, ${ink(0.1)})`,
            }}
          />
        </>
      ) : (
        <img
          src={FIGURE}
          style={{
            ...layer,
            top: centred ? 100 : 60,
            left: centred ? 450 : 870,
            width: 300,
            height: 597,
            objectFit: "contain",
            opacity: centred ? 0.55 : 1,
          }}
          alt=""
        />
      )}
    </div>
  );
}

function Frame({
  cover,
  centred = false,
  host,
  asOf,
  children,
}: {
  cover: boolean;
  centred?: boolean;
  host: string;
  asOf?: string;
  children: ReactNode;
}) {
  return (
    <div
      lang="th"
      style={{
        position: "relative",
        display: "flex",
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        background: INK,
        color: BONE,
        fontFamily: "Alumni Sans, IBM Plex Sans Thai",
        fontWeight: 700,
      }}
    >
      <Backdrop cover={cover} centred={centred} />
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          padding: `48px ${MARGIN}px 40px`,
        }}
      >
        <Masthead />
        {children}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 28,
            lineHeight: 1.4,
            color: bone(0.7),
          }}
        >
          <div>{host}</div>
          {asOf && <div>{asOf}</div>}
        </div>
      </div>
    </div>
  );
}

/** A name with a line or two about it, beside the cover. */
function Heading({ chips, title, facts }: { chips?: string[]; title: string; facts: string[] }) {
  // A long name gets smaller letters before it gets cut.
  const fontSize = title.length > 44 ? 60 : title.length > 22 ? 76 : 100;
  // Balancing keeps a long name from ending on one word, but splits a short one mid-phrase.
  const textWrap = title.length > 44 ? "balance" : "wrap";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, width: 760 }}>
      {chips && chips.length > 0 && (
        <div style={{ display: "flex", gap: 12 }}>
          {chips.map((chip) => (
            <Chip key={chip} background={SCARLET}>
              {chip}
            </Chip>
          ))}
        </div>
      )}
      <Lines text={title} max={3} style={{ fontSize, lineHeight: 1.25, textWrap, ...SILVER }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {facts.map((fact) => (
          <Lines
            key={fact}
            text={fact}
            max={2}
            style={{ fontSize: 34, lineHeight: 1.4, color: bone(0.88) }}
          />
        ))}
      </div>
    </div>
  );
}

function Versus({ board }: { board: VersusBoard }) {
  const { centre, sides } = board;
  const [home, away] = sides;
  const side = (team: VersusBoard["sides"][number]) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 14,
        width: 330,
        opacity: team.dim ? 0.55 : 1,
      }}
    >
      <Crest logo={team.logo} size={148} />
      <Lines
        text={team.name}
        max={2}
        style={{ fontSize: 42, lineHeight: 1.3, textAlign: "center" }}
      />
    </div>
  );
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 20 }}>
      {side(home)}
      <div style={{ display: "flex", justifyContent: "center", width: 370 }}>
        {centre.kind === "score" ? (
          <div style={{ fontSize: 170, lineHeight: 1, fontWeight: 900, ...SILVER }}>
            {`${centre.scores[0]}–${centre.scores[1]}`}
          </div>
        ) : centre.kind === "kickoff" ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ fontSize: 40, lineHeight: 1.4 }}>{centre.day}</div>
            <div style={{ fontSize: 120, lineHeight: 1, fontWeight: 900, ...SILVER }}>
              {centre.time}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 130, lineHeight: 1, fontWeight: 900, ...BLOOD }}>VS</div>
        )}
      </div>
      {side(away)}
    </div>
  );
}

/** What fits between a table's title and the site's address. */
const TABLE_ROWS = 4;

function Row({
  rank,
  logo,
  name,
  highlighted,
  children,
}: {
  rank: string | null;
  logo: string | null;
  name: string;
  highlighted: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 18,
        height: 68,
        padding: "0 22px",
        borderRadius: 16,
        background: highlighted ? "rgba(124, 5, 4, 0.75)" : bone(0.08),
        fontSize: 36,
        lineHeight: 1.3,
      }}
    >
      {rank !== null && <div style={{ width: 34, color: bone(0.7) }}>{rank}</div>}
      <Crest logo={logo} size={48} />
      <Lines text={name} max={1} style={{ flexGrow: 1, flexBasis: 0 }} />
      {children}
    </div>
  );
}

function Ranking({ rows }: { rows: RankingBoard["rows"] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 780 }}>
      {rows.slice(0, TABLE_ROWS).map((row) => (
        <Row key={row.name} {...row}>
          {row.result && <div>{row.result}</div>}
        </Row>
      ))}
    </div>
  );
}

const COLUMN_COLOURS: Record<TableStory["columns"][number]["look"], string> = {
  plain: bone(0.88),
  strong: "#ffffff",
  gold: "#f5c542",
  silver: "#d0d4da",
  bronze: "#d08b52",
};

function Table({ story }: { story: TableStory }) {
  const cell: CSSProperties = { width: 92, textAlign: "center" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 780 }}>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 18, padding: "0 22px" }}>
        {story.columns.map(({ label, look }) => (
          <div
            key={label}
            style={{ ...cell, fontSize: 28, lineHeight: 1.4, color: COLUMN_COLOURS[look] }}
          >
            {label}
          </div>
        ))}
      </div>
      {story.rows.slice(0, TABLE_ROWS).map((row) => (
        <Row key={row.name} {...row}>
          {row.cells.map((value, index) => {
            const column = story.columns[index];
            return (
              <div
                key={column?.label}
                style={{ ...cell, color: COLUMN_COLOURS[column?.look ?? "plain"] }}
              >
                {value}
              </div>
            );
          })}
        </Row>
      ))}
    </div>
  );
}

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");

export function PreviewPicture({
  card,
  cover,
  host,
  asOf,
}: {
  card: PreviewCard;
  /** Whether the card's cover could be loaded. */
  cover: boolean;
  host: string;
  /** When the data was read, for a table that keeps changing. */
  asOf: string;
}) {
  switch (card.kind) {
    case "page":
      return (
        <Frame cover={cover} host={host}>
          <Heading title={card.title} facts={[card.subtitle]} />
        </Frame>
      );
    case "event":
      return (
        <Frame cover={cover} host={host}>
          <Heading
            chips={card.tags}
            title={card.name}
            facts={[`${card.day} · ${card.time} น.`, ...(card.place ? [card.place] : [])]}
          />
        </Frame>
      );
    case "place":
      return (
        <Frame cover={cover} host={host}>
          <Heading chips={[card.category]} title={card.name} facts={[card.where]} />
        </Frame>
      );
    case "table":
      return (
        <Frame cover={false} host={host} asOf={asOf}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <Lines
              text={card.title}
              max={1}
              style={{ fontSize: 64, lineHeight: 1.25, ...SILVER }}
            />
            <Table story={card} />
          </div>
        </Frame>
      );
    case "match": {
      const versus = card.board.kind === "versus";
      const status = <Chip background={TONES[card.status.tone]}>{card.status.label}</Chip>;
      const where = join(...card.notes, card.when, card.place);
      return (
        <Frame cover={cover && versus} centred={versus} host={host}>
          <div style={{ display: "flex", flexDirection: "column", gap: versus ? 20 : 12 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: versus ? "center" : "flex-start",
                gap: 20,
              }}
            >
              <Lines
                text={card.title}
                max={1}
                style={{ fontSize: 58, lineHeight: 1.25, ...SILVER }}
              />
              {status}
            </div>
            {card.board.kind === "versus" ? (
              <Versus board={card.board} />
            ) : (
              <Ranking rows={card.board.rows} />
            )}
            <Lines
              text={join(card.round, where)}
              max={versus ? 2 : 1}
              style={{
                fontSize: 30,
                lineHeight: 1.4,
                color: bone(0.88),
                textAlign: versus ? "center" : "left",
              }}
            />
          </div>
        </Frame>
      );
    }
  }
}

/** The institutions' logos a card shows. */
export function cardLogos(card: PreviewCard) {
  const teams = teamsOf(card);
  return [...new Set(teams.flatMap((team) => (team.logo ? [team.logo] : [])))];
}

function teamsOf(card: PreviewCard | Story): readonly { logo: string | null }[] {
  if (card.kind === "table") return card.rows;
  if (card.kind !== "match") return [];
  return card.board.kind === "versus" ? card.board.sides : card.board.rows;
}
