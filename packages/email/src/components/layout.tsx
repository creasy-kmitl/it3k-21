/** @jsxImportSource react */
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import { BRAND, theme } from "../theme";

export type EmailContext = {
  /** Origin of the web app, e.g. https://it3kings.com */
  webOrigin: string;
  /** Origin of the API worker, where uploaded images are served. */
  apiOrigin: string;
};

export const text: CSSProperties = {
  margin: "0 0 16px",
  fontSize: "15px",
  lineHeight: "26px",
  color: theme.body,
};

export const mutedText: CSSProperties = {
  ...text,
  fontSize: "13px",
  lineHeight: "22px",
  color: theme.muted,
};

export function EmailLayout({
  ctx,
  preview,
  title,
  children,
  footer,
}: {
  ctx: EmailContext;
  preview: string;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Html lang="th">
      <Head>
        {/* Already dark, so clients that honour this leave the colours alone. */}
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Alumni+Sans:wght@600&family=IBM+Plex+Sans+Thai:wght@400;600;700&display=swap"
        />
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          margin: 0,
          padding: 0,
          backgroundColor: theme.ink,
          fontFamily: theme.fontFamily,
          color: theme.body,
        }}
      >
        <Container style={{ maxWidth: "600px", margin: "0 auto", backgroundColor: theme.ink }}>
          <Link href={ctx.webOrigin} style={bannerLink}>
            <Img
              src={`${ctx.webOrigin}/brand/email-header.jpg`}
              width="600"
              alt={`${BRAND} ครั้งที่ 21`}
              style={{ display: "block", width: "100%", height: "auto" }}
            />
          </Link>

          <Section style={{ padding: "20px 24px 12px" }}>
            <Heading as="h1" style={titleStyle}>
              {title}
            </Heading>
            {children}
          </Section>

          <Section style={{ padding: "0 24px 40px", textAlign: "center" }}>
            <Hr style={{ borderColor: theme.border, margin: "0 0 24px" }} />
            <Text style={hostedBy}>HOSTED BY IT KMITL</Text>
            {footer}
            <Text style={{ ...mutedText, fontSize: "12px", margin: "4px 0 0" }}>
              อีเมลนี้ส่งจากระบบ {BRAND} ·{" "}
              <Link
                href={ctx.webOrigin}
                style={{ color: theme.muted, textDecoration: "underline" }}
              >
                {ctx.webOrigin.replace(/^https?:\/\//, "")}
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

// The text styles are what a client with images off shows as the banner.
const bannerLink: CSSProperties = {
  display: "block",
  fontSize: "28px",
  lineHeight: "40px",
  fontWeight: 700,
  textAlign: "center",
  textDecoration: "none",
  color: theme.bone,
};

const titleStyle: CSSProperties = {
  margin: "0 0 20px",
  fontSize: "30px",
  lineHeight: "42px",
  fontWeight: 700,
  textAlign: "center",
  color: theme.bone,
};

const hostedBy: CSSProperties = {
  margin: "0 0 8px",
  fontFamily: theme.displayFamily,
  fontSize: "15px",
  lineHeight: "20px",
  fontWeight: 600,
  letterSpacing: "0.4em",
  color: theme.muted,
};

/** The home page's main button: a blood red pill, lit where the client draws shadows. */
export function PrimaryButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "8px 0 24px", textAlign: "center" }}>
      <Button
        href={href}
        style={{
          backgroundColor: theme.red,
          color: theme.bone,
          borderRadius: "999px",
          boxShadow: "0 0 24px -6px rgba(192, 0, 0, 0.6)",
          fontSize: "15px",
          fontWeight: 600,
          lineHeight: "20px",
          padding: "13px 26px",
          textDecoration: "none",
          display: "inline-block",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

export type InfoRow = { label: string; value: ReactNode };

/** Label/value pairs ruled apart like the home page's facts, one per line on every screen width. */
export function InfoTable({ rows }: { rows: InfoRow[] }) {
  return (
    <Section style={{ borderBottom: `1px solid ${theme.border}`, margin: "0 0 24px" }}>
      {rows.map((row) => (
        <Row key={row.label} style={{ borderTop: `1px solid ${theme.border}` }}>
          <Column
            style={{
              width: "38%",
              padding: "12px 12px 12px 0",
              verticalAlign: "top",
              fontSize: "13px",
              lineHeight: "20px",
              color: theme.muted,
            }}
          >
            {row.label}
          </Column>
          <Column
            style={{
              padding: "12px 0",
              verticalAlign: "top",
              fontSize: "14px",
              lineHeight: "20px",
              fontWeight: 600,
              color: theme.bone,
              wordBreak: "break-word",
            }}
          >
            {row.value}
          </Column>
        </Row>
      ))}
    </Section>
  );
}

/** A coloured pill for a status. */
export function StatusBadge({
  tone,
  children,
}: {
  tone: "success" | "danger" | "neutral";
  children: ReactNode;
}) {
  const colors = {
    success: { backgroundColor: "#12301c", color: "#86efac" },
    danger: { backgroundColor: "#450a0a", color: "#fca5a5" },
    neutral: { backgroundColor: theme.border, color: theme.bone },
  }[tone];
  return (
    <span
      style={{
        ...colors,
        display: "inline-block",
        borderRadius: "999px",
        padding: "2px 10px",
        fontSize: "13px",
        fontWeight: 600,
        lineHeight: "20px",
      }}
    >
      {children}
    </span>
  );
}

export function greeting(name: string | null | undefined) {
  const trimmed = name?.trim();
  return trimmed ? `สวัสดีคุณ${trimmed}` : "สวัสดี";
}
