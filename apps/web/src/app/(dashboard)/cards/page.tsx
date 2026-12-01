"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { CreditCard } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { AccountFormSheet } from "@/components/forms/account-form-sheet"
import { PluggyConnectModal } from "@/components/pluggy/pluggy-connect-modal"
import { ConnectedBanksPanel } from "@/components/pluggy/connected-banks-panel"
import { RowActions } from "@/components/dashboard/row-actions"
import { CardInfo } from "@/components/cards/card-info"
import { accountsService } from "@/services/accounts.service"
import type { Account } from "@/types/entities"

export default function CartoesPage() {
  const router = useRouter()
  const [cards, setCards] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [editingCard, setEditingCard] = useState<Account | null>(null)

  const load = useCallback(async () => {
    try {
      const accounts = await accountsService.findAll()
      setCards((Array.isArray(accounts) ? accounts : []).filter((a) => a && a.type === "cartao"))
      setError(false)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8">
      <PageHeader
        title="Cartões"
        description="Seus cartões de crédito, com limite, vencimento e fatura de cada mês."
        breadcrumbs={[{ label: "Cartões" }]}
        actions={
          <div className="flex items-center gap-3">
            <PluggyConnectModal onSuccess={load} />
            <AccountFormSheet onAccountCreated={load} />
          </div>
        }
      />

      <ConnectedBanksPanel onRefreshNeeded={load} />

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-400">
          <span>Não foi possível carregar os cartões.</span>
          <button onClick={load} className="cursor-pointer rounded-xl px-3 py-1.5 font-medium hover:bg-rose-500/10">
            Tentar novamente
          </button>
        </div>
      )}

      {loading ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Carregando cartões...</p>
      ) : cards.length > 0 ? (
        <div className="grid gap-6 md:grid-cols-2">
          {cards.map((card) => (
            <div
              key={card.id}
              onClick={() => router.push(`/cards/${card.id}`)}
              className="group cursor-pointer rounded-[24px] border border-border/30 bg-linear-to-br from-rose-500/10 to-rose-600/5 p-8 shadow-[0_20px_40px_-5px_rgba(0,0,0,0.06)] transition-all duration-200 hover:-translate-y-1 dark:shadow-[0_20px_40px_-5px_rgba(0,0,0,0.2)]"
            >
              <div className="mb-6 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-background/80 text-rose-500 backdrop-blur dark:bg-sidebar/80">
                    <CreditCard className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words text-lg font-semibold">{card.name}</h3>
                      {card.pluggyAccountId && (
                        <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          Open Finance
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {/* Evita que o menu de ações dispare a navegação do cartão */}
                <div onClick={(e) => e.stopPropagation()}>
                  <RowActions
                    deleteConfirmMessage={`Tem certeza que deseja excluir o cartão "${card.name}"?`}
                    onEdit={() => setEditingCard(card)}
                    onDelete={async () => {
                      await accountsService.remove(card.id)
                      load()
                    }}
                  />
                </div>
              </div>
              <CardInfo account={card} compact />
            </div>
          ))}
        </div>
      ) : (
        !error && (
          <div className="rounded-[24px] border border-dashed border-border/60 bg-background/50 p-12 text-center dark:bg-sidebar/50">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-muted/60 text-muted-foreground">
              <CreditCard className="size-6" />
            </div>
            <h3 className="mb-1 text-lg font-semibold">Nenhum cartão encontrado</h3>
            <p className="mx-auto mb-6 max-w-sm text-sm text-muted-foreground">
              Conecte seu banco via Open Finance para importar seus cartões com limite e fatura, ou adicione um cartão
              manualmente.
            </p>
            <div className="flex items-center justify-center gap-3">
              <AccountFormSheet onAccountCreated={load} />
              <PluggyConnectModal onSuccess={load} />
            </div>
          </div>
        )
      )}

      <AccountFormSheet
        initialData={editingCard}
        open={!!editingCard}
        onOpenChange={(open) => !open && setEditingCard(null)}
        onAccountCreated={load}
      />
    </div>
  )
}
