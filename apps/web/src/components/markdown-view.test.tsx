import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

import { ENV } from "../env.public";
import { MarkdownView } from "./markdown-view";

afterEach(cleanup);

test("shows uploaded pictures and only the text of any other", () => {
  const upload = `${ENV.VITE_SERVER_URL}/api/files/public/f1`;
  const view = render(
    <MarkdownView
      markdown={`![สนาม](${upload})\n\n![แผนที่](https://tracker.example/x.png)\n\nจบ`}
    />,
  );
  const images = [...view.container.querySelectorAll("img")];
  expect(images.map((image) => image.getAttribute("src"))).toEqual([`${upload}?w=960`]);
  expect(view.getByText("แผนที่")).toBeTruthy();
  expect(view.getByText("จบ")).toBeTruthy();
});
