/** `response`, with headers that stop any site from showing the page in a frame. */
export function denyFraming(response: Response): Response {
  if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
  // A copy: headers of a response from another worker cannot be changed.
  const page = new Response(response.body, response);
  page.headers.append("Content-Security-Policy", "frame-ancestors 'none'");
  // For browsers that do not know frame-ancestors.
  page.headers.set("X-Frame-Options", "DENY");
  return page;
}
