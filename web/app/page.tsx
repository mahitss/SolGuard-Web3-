import { Console } from "../components/Console";
import { StatusBar } from "../components/StatusBar";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] text-[#111111]">
      <StatusBar />
      <Console />
    </div>
  );
}
