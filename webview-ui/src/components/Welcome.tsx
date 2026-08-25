import { vscode } from "../vscode";
import { Button } from "./ui";

export default function Welcome({ version }: { version: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 text-center min-h-[60vh]">
      <h1 className="text-2xl font-semibold m-0">StreamLens</h1>
      <p className="text-vscode-desc text-sm m-0 max-w-md">
        VS Code için açık kaynak Kafka arayüzü. Başlamak için bir cluster
        ekleyin; cluster'ınıza bağlanın, broker'ları ve sağlık durumunu görün.
      </p>
      <Button onClick={() => vscode.postMessage({ command: "openAddForm" })}>
        Cluster Ekle
      </Button>
      <span className="text-vscode-desc text-[11px]">v{version}</span>
    </div>
  );
}
