export default function ListeningLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <div className="ielts-font-root flex min-h-0 w-full min-w-0 flex-1 flex-col">
            {children}
        </div>
    );
}
