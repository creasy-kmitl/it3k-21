import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { RootProvider } from "fumadocs-ui/provider/tanstack";

import { robotsMeta } from "@/lib/deploy-stage";
import appCss from "@/styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "คู่มือการใช้งาน · IT3Kings" },
      {
        name: "description",
        content: "คู่มือการใช้งานระบบ IT3Kings สำหรับผู้เข้าร่วม นักกีฬา สตาฟ และนักพัฒนา",
      },
      ...robotsMeta,
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    // Dark is the only mode, as on the web.
    <html lang="th" className="dark">
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col">
        <RootProvider theme={{ enabled: false }}>
          <Outlet />
        </RootProvider>
        <Scripts />
      </body>
    </html>
  );
}
