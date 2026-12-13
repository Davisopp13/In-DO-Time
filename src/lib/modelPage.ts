// Accept public listing paths only. Never forward query values or fragments.
export function modelPage(input: string) {
  if (
    typeof input !== "string" ||
    input.length > 2048 ||
    !/^https:\/\//i.test(input) ||
    /[\\\s@%]/.test(input.split(/[?#]/)[0])
  )
    return "";
  try {
    const u = new URL(input);
    if (
      u.username ||
      u.password ||
      u.port ||
      u.pathname.length > 500 ||
      [...u.searchParams.keys()].some(
        (k) =>
          !/^(utm_[a-z_]+|from|share|ref|source|profileId|fbclid|gclid|i|s|modelId|share_source)$/i.test(
            k,
          ),
      )
    )
      return "";
    const h = u.hostname.replace(/^www\./, "");
    const path = u.pathname;
    if (
      h === "makerworld.com" &&
      /^\/(?:[a-z]{2}\/)?models\/\d+[a-z0-9-]*\/?$/i.test(path)
    )
      u.hostname = "makerworld.com";
    else if (
      h === "printables.com" &&
      /^\/model\/\d+[a-z0-9-]*\/?$/i.test(path)
    )
      u.hostname = "www.printables.com";
    else if (h === "instructables.com" && /^\/[a-z0-9-]+\/?$/i.test(path)) {
      u.hostname = "www.instructables.com";
      if (!path.endsWith("/")) u.pathname += "/";
    } else if (
      h === "cults3d.com" &&
      /^\/[a-z]{2}\/3d-model\/[a-z0-9-]+\/[a-z0-9-]+\/?$/i.test(path)
    )
      u.hostname = "cults3d.com";
    else return "";
    return u.origin + u.pathname;
  } catch {
    return "";
  }
}
