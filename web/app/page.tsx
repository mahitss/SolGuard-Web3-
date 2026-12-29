import { Console } from "../components/Console";
import { StatusBar } from "../components/StatusBar";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <StatusBar />
      <Console />
    </div>
  );
}
