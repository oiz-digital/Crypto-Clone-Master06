import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useListApiKeys, useCreateApiKey, useDeleteApiKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Copy, Trash2, Plus, Key, Terminal } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

export default function ApiKeysPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: keysData, isLoading } = useListApiKeys();
  const createKey = useCreateApiKey();
  const deleteKey = useDeleteApiKey();

  const [createOpen, setCreateOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKeyData, setCreatedKeyData] = useState<{ key: string; secret: string } | null>(null);

  const keys = Array.isArray(keysData) ? keysData : [];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName) return;
    createKey.mutate({ data: { name: newKeyName } }, {
      onSuccess: (data: any) => {
        setCreatedKeyData({ key: data.key, secret: data.secret });
        setNewKeyName("");
        queryClient.invalidateQueries({ queryKey: ["/api/v1/user/api-keys"] });
      },
      onError: (err: any) => toast({ title: "Failed to create API key", description: err.message, variant: "destructive" })
    });
  };

  const handleDelete = (id: string) => {
    if (!confirm("Delete this API key? This cannot be undone.")) return;
    deleteKey.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "API key deleted" });
        queryClient.invalidateQueries({ queryKey: ["/api/v1/user/api-keys"] });
      },
      onError: (err: any) => toast({ title: "Failed to delete", description: err.message, variant: "destructive" })
    });
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied to clipboard" });
  };

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <Terminal className="h-5 w-5 text-primary" /> API Keys
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage programmatic access to your account</p>
          </div>

          <Dialog open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) setCreatedKeyData(null); }}>
            <DialogTrigger asChild>
              <Button size="sm" className="font-bold gap-2 shadow-lg shadow-primary/20">
                <Plus className="h-4 w-4" /> New API Key
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              {createdKeyData ? (
                <>
                  <DialogHeader>
                    <DialogTitle className="font-black">API Key Created!</DialogTitle>
                    <DialogDescription>
                      <span className="flex items-center gap-2 text-destructive font-semibold mt-1">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        Copy your secret now — it won't be shown again.
                      </span>
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-2">
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">API Key</Label>
                      <div className="flex items-center gap-2">
                        <Input readOnly value={createdKeyData.key}
                          className="font-mono text-xs h-9 bg-muted/60 border-border/50" />
                        <Button variant="outline" size="icon" className="h-9 w-9 shrink-0"
                          onClick={() => copyToClipboard(createdKeyData.key)}>
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">API Secret</Label>
                      <div className="flex items-center gap-2">
                        <Input readOnly value={createdKeyData.secret}
                          className="font-mono text-xs h-9 bg-muted/60 border-border/50" />
                        <Button variant="outline" size="icon" className="h-9 w-9 shrink-0"
                          onClick={() => copyToClipboard(createdKeyData.secret)}>
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button onClick={() => setCreateOpen(false)} className="w-full font-bold">I've saved my secret</Button>
                  </DialogFooter>
                </>
              ) : (
                <>
                  <DialogHeader>
                    <DialogTitle className="font-black">Create API Key</DialogTitle>
                    <DialogDescription>Give your key a descriptive name to identify it later.</DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleCreate} className="space-y-4 py-2">
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">Key Name</Label>
                      <Input value={newKeyName} onChange={e => setNewKeyName(e.target.value)} required
                        placeholder="e.g. Trading Bot Prod"
                        className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary" />
                    </div>
                    <DialogFooter className="gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
                      <Button type="submit" size="sm" disabled={createKey.isPending} className="font-bold">
                        {createKey.isPending ? "Creating..." : "Create Key"}
                      </Button>
                    </DialogFooter>
                  </form>
                </>
              )}
            </DialogContent>
          </Dialog>
        </div>

        {/* Info banner */}
        <div className="flex items-start gap-3 p-4 rounded-xl border border-yellow-500/20 bg-yellow-500/5">
          <AlertTriangle className="h-4 w-4 text-yellow-500 shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground leading-relaxed">
            <span className="font-semibold text-foreground">Never share your API secret.</span> Anyone with your API key and secret can trade on your behalf. Revoke any key you suspect has been compromised.
          </p>
        </div>

        <Card className="glass-card overflow-hidden">
          <CardHeader className="py-4 px-5 border-b border-border/50">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Key className="h-4 w-4 text-primary" /> Active Keys
            </CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">Name</th>
                  <th className="px-5 py-3 text-left font-semibold">Key Prefix</th>
                  <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Created</th>
                  <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Last Used</th>
                  <th className="px-5 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <tr key={i}><td colSpan={5} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                  ))
                ) : keys.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-14 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <Terminal className="h-8 w-8 text-muted-foreground/30" />
                        <p className="text-sm text-muted-foreground">No API keys yet</p>
                        <p className="text-xs text-muted-foreground">Create one to start building with the Zebvix API</p>
                      </div>
                    </td>
                  </tr>
                ) : keys.map((k: any) => (
                  <tr key={k.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 font-bold text-sm">{k.name}</td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground">
                      {k.key?.substring(0, 8)}••••••••••
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground hidden sm:table-cell">{formatDate(k.createdAt)}</td>
                    <td className="px-5 py-3 text-xs text-muted-foreground hidden md:table-cell">
                      {k.lastUsedAt ? formatDate(k.lastUsedAt) : <span className="text-muted-foreground/50">Never</span>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-400 hover:bg-red-500/10 hover:text-red-400"
                        onClick={() => handleDelete(k.id)} disabled={deleteKey.isPending}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </DashboardLayout>
  );
}
