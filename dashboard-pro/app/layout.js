import "./globals.css";

export const metadata = {
  title: "Code Review Console",
  description: "Manage projects and track review cycles",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
