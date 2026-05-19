import { NewsKindleBasketProvider } from "@/components/news-kindle-basket-provider";

export default function NewsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <NewsKindleBasketProvider>{children}</NewsKindleBasketProvider>;
}
