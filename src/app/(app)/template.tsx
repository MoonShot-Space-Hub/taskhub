/** Each screen fades in gently when you move between screens (off if the phone asks for less motion). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="motion-safe:animate-fade-in">{children}</div>;
}
