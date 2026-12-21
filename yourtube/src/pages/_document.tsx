import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    // next-themes sets the theme class before React loads.
    <Html lang="en" suppressHydrationWarning>
      <Head />
      <body className="antialiased">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
