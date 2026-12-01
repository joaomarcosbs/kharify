"use client"

import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { pluggyService, pluggyErrorMessage } from "@/services/pluggy.service"
import { Landmark, ShieldCheck, RefreshCw, Sparkles, CheckCircle2, KeyRound, ArrowRight, AlertCircle } from "lucide-react"

interface PluggyConnectModalProps {
  onSuccess?: () => void
}

export function PluggyConnectModal({ onSuccess }: PluggyConnectModalProps) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [manualItemId, setManualItemId] = useState("")
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedId = manualItemId.trim()
    if (!trimmedId) return

    setLoading(true)
    setErrorMessage(null)
    try {
      await pluggyService.registerItem({
        itemId: trimmedId,
      })

      setSuccessMessage("Conta do Meu Pluggy vinculada e sincronizada!")
      setTimeout(() => {
        setOpen(false)
        setSuccessMessage(null)
        setManualItemId("")
        onSuccess?.()
      }, 1200)
    } catch (err: unknown) {
      console.error("Failed to link manual itemId:", err)
      setErrorMessage(pluggyErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger onClick={() => setErrorMessage(null)} className="inline-flex items-center justify-center h-10 px-4 gap-2 rounded-xl border border-primary/20 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary transition-all shadow-xs text-sm font-medium cursor-pointer">
        <Landmark className="size-4 text-primary" />
        <span>Conectar Banco (Open Finance)</span>
      </DialogTrigger>

      <DialogContent className="sm:max-w-[480px] p-6 rounded-3xl">
        <DialogHeader className="gap-2">
          <div className="size-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-1">
            <Sparkles className="size-6" />
          </div>
          <DialogTitle className="text-xl font-semibold">Conectar via Open Finance</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Conecte seu banco no portal Meu Pluggy e vincule aqui o Item ID para importar contas e extratos automaticamente.
          </DialogDescription>
        </DialogHeader>

        {successMessage ? (
          <div className="my-6 flex flex-col items-center justify-center p-6 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 text-center animate-in fade-in zoom-in-95">
            <CheckCircle2 className="size-10 text-emerald-500 mb-2" />
            <p className="font-semibold text-foreground">{successMessage}</p>
            <p className="text-xs text-muted-foreground mt-1">Atualizando contas e transações...</p>
          </div>
        ) : (
          <div className="space-y-4 my-2">
            <div className="rounded-2xl bg-muted/40 p-3.5 flex items-start gap-3 border border-border/50 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                O login no banco acontece no <strong>Meu Pluggy</strong>. O Kharify nunca vê nem armazena suas credenciais bancárias, só o Item ID.
              </span>
            </div>

            {/* Input manual de Item ID do Meu Pluggy */}
            <form onSubmit={handleManualSubmit} className="p-3.5 rounded-2xl border border-border/60 bg-muted/20 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <KeyRound className="size-3.5 text-primary" />
                <span>Vincular por Item ID do Meu Pluggy</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Já conectou seu banco no portal <code>meu.pluggy.ai</code>? Insira o <strong>Item ID</strong> para importar:
              </p>
              <div className="flex items-center gap-2 pt-1">
                <Input
                  value={manualItemId}
                  onChange={(e) => setManualItemId(e.target.value)}
                  placeholder="Ex: 4d9a16f2-8924-4f8e-a6a3-83214b7e804f"
                  disabled={loading}
                  className="h-9 text-xs font-mono"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={loading || !manualItemId.trim()}
                  className="h-9 px-3 gap-1 rounded-xl text-xs shrink-0 cursor-pointer"
                >
                  <span>Vincular</span>
                  <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </form>

            {errorMessage && (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {loading && (
              <div className="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground">
                <RefreshCw className="size-4 animate-spin text-primary" />
                <span>Sincronizando com a Pluggy (pode levar alguns segundos)...</span>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
