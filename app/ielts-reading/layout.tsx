export default function IeltsReadingLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <div className="ielts-font-root w-full min-w-0 flex-1 flex-col">
            {children}
        </div>
    );
}
