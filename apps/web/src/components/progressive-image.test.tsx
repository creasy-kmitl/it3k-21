import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { fileContentUrl, imageAt, publicFileUrl } from "@/lib/files";
import { ProgressiveImage } from "./progressive-image";

afterEach(cleanup);

const blur = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-slot="image-blur"]');

test("an uploaded picture shows its blurred copy until it has loaded", () => {
  const src = publicFileUrl("cover");
  const { container } = render(<ProgressiveImage src={src} alt="ปก" sizes="100vw" />);
  const image = screen.getByRole("img", { name: "ปก" });
  expect(blur(container)?.style.backgroundImage).toContain(`${src}?w=24`);
  expect(image.className).toContain("opacity-0");
  expect(blur(container)?.className).not.toContain("opacity-0");

  fireEvent.load(image);
  expect(image.className).not.toContain("opacity-0");
  expect(blur(container)?.className).toContain("opacity-0");
});

test("the browser may choose among the stored sizes", () => {
  const src = fileContentUrl("card");
  render(<ProgressiveImage src={src} alt="ปก" sizes="50vw" />);
  const image = screen.getByRole("img", { name: "ปก" });
  expect(image.getAttribute("srcset")).toBe(
    `${src}?w=160 160w, ${src}?w=480 480w, ${src}?w=960 960w, ${src}?w=1920 1920w`,
  );
  expect(image.getAttribute("sizes")).toBe("50vw");
});

test("a picture from elsewhere loads as it is, without a blurred copy", () => {
  const src = "https://cdn.test/poster.jpg";
  const { container } = render(<ProgressiveImage src={src} alt="ปก" sizes="100vw" />);
  const image = screen.getByRole("img", { name: "ปก" });
  expect(blur(container)).toBeNull();
  expect(image.getAttribute("srcset")).toBeNull();
  expect(image.className).not.toContain("opacity-0");
});

test("a new picture starts blurred again", () => {
  const view = render(<ProgressiveImage src={publicFileUrl("a")} alt="ปก" sizes="100vw" />);
  fireEvent.load(screen.getByRole("img", { name: "ปก" }));
  view.rerender(<ProgressiveImage src={publicFileUrl("b")} alt="ปก" sizes="100vw" />);
  expect(screen.getByRole("img", { name: "ปก" }).className).toContain("opacity-0");
});

test("imageAt sizes this API's file links only", () => {
  expect(imageAt(publicFileUrl("a"), 160)).toBe(`${publicFileUrl("a")}?w=160`);
  for (const other of [
    "https://lh3.googleusercontent.com/a/x",
    `${publicFileUrl("a")}?download=1`,
    "https://evil.test/api/files/public/a",
  ])
    expect(imageAt(other, 160)).toBe(other);
  expect(imageAt(null, 160)).toBeUndefined();
});
