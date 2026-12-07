const configuredBasePath = import.meta.env.BASE_URL.replace(/\/+$/, "");

export function appUrl(pathname: string) {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${configuredBasePath}${path}` || "/";
}

export function appPathname(pathname: string) {
  if (!configuredBasePath) return pathname;
  const stripped = pathname.startsWith(configuredBasePath)
    ? pathname.slice(configuredBasePath.length)
    : pathname;
  return stripped || "/";
}
