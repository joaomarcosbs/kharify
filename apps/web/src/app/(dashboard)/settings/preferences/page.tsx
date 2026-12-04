"use client"

import { useEffect, useState } from "react"
import { PageHeader } from "@/components/page-header"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Save, ArrowLeft } from "lucide-react"
import Link from "next/link"
import { settingsService } from "@/services/settings.service"
import { organizationService } from "@/services/organization.service"
import { useOrganizationStore } from "@/stores/organization-store"

export default function PreferencesPage() {
  const [currency, setCurrency] = useState("BRL")
  const activeOrganization = useOrganizationStore((s) => s.activeOrganization)
  const setActiveOrganization = useOrganizationStore((s) => s.setActiveOrganization)
  const [cycleStart, setCycleStart] = useState(String(activeOrganization?.cycleStartDay ?? 1))
  const [saveError, setSaveError] = useState<string | null>(null)
  const [alertLowBalance, setAlertLowBalance] = useState(true)
  const [alertDebt, setAlertDebt] = useState(true)
  const [weeklyDigest, setWeeklyDigest] = useState(false)

  useEffect(() => {
    settingsService.getSettings().then((settings) => {
      setCurrency(settings.baseCurrency)
      setAlertLowBalance(settings.lowBalanceAlert)
      setAlertDebt(settings.debtAlert)
      setWeeklyDigest(settings.weeklyDigest)
    })
  }, [])

  const savePreferences = async () => {
    setSaveError(null)
    // The cycle start day is shared by the whole organization, so it lives on the server.
    if (activeOrganization && Number(cycleStart) !== (activeOrganization.cycleStartDay ?? 1)) {
      try {
        const updated = await organizationService.update(activeOrganization.id, {
          cycleStartDay: Number(cycleStart),
        })
        setActiveOrganization({ ...activeOrganization, ...updated })
      } catch {
        setSaveError("Não foi possível salvar o início do ciclo. Só donos e gestores podem alterá-lo.")
        return
      }
    }
    await settingsService.updateSettings({
      baseCurrency: currency as "BRL" | "USD" | "EUR",
      lowBalanceAlert: alertLowBalance,
      debtAlert: alertDebt,
      weeklyDigest,
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-12">
      <Link href="/settings" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground w-fit group">
        <ArrowLeft className="size-4 group-hover:-translate-x-1 transition-transform" /> Voltar para Configurações
      </Link>
      
      <PageHeader
        title="Preferências"
        description="Ajuste a moeda, ciclo contábil e como quer ser notificado."
        breadcrumbs={[
          { label: "Configurações", href: "/settings" },
          { label: "Preferências" }
        ]}
      />

      <div className="flex flex-col gap-6">
        
        {/* Regionais */}
        <div className="rounded-2xl border border-border/50 bg-background dark:bg-sidebar shadow-sm p-6 flex flex-col gap-5">
          <div className="mb-2">
            <h3 className="text-base font-semibold">Regionais e Contabilidade</h3>
            <p className="text-[13px] text-muted-foreground mt-1">Configurações que afetam como seus números são calculados e exibidos.</p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium">Moeda Base</label>
              <select 
                value={currency} 
                onChange={(e) => setCurrency(e.target.value)}
                className="flex h-10 w-full items-center justify-between rounded-xl border border-border/50 bg-transparent px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
              >
                <option value="BRL">R$ Real Brasileiro (BRL)</option>
                <option value="USD">$ Dólar Americano (USD)</option>
                <option value="EUR">€ Euro (EUR)</option>
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium">Início do Ciclo Contábil</label>
              <span className="text-[13px] text-muted-foreground -mt-1">Totais mensais, gráficos e limites vão do dia escolhido até o dia anterior do mês seguinte, e o mês leva o nome de quando começa.</span>
              <select 
                value={cycleStart} 
                onChange={(e) => setCycleStart(e.target.value)}
                className="flex h-10 w-full items-center justify-between rounded-xl border border-border/50 bg-transparent px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
              >
                {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={day}>Dia {day}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Notificações */}
        <div className="rounded-2xl border border-border/50 bg-background dark:bg-sidebar shadow-sm p-6 flex flex-col gap-6">
          <div className="mb-2">
            <h3 className="text-base font-semibold">Notificações e Alertas</h3>
            <p className="text-[13px] text-muted-foreground mt-1">Escolha sobre o que o Kharify deve te avisar por e-mail ou push.</p>
          </div>
          
          <div className="flex items-center justify-between">
            <div className="flex flex-col mr-4">
              <span className="text-sm font-medium">Alerta de Saldo Baixo</span>
              <span className="text-[13px] text-muted-foreground mt-0.5">Aviso quando as saídas superarem as entradas consolidadas.</span>
            </div>
            <Switch checked={alertLowBalance} onCheckedChange={setAlertLowBalance} />
          </div>
          
          <hr className="border-border/50" />

          <div className="flex items-center justify-between">
            <div className="flex flex-col mr-4">
              <span className="text-sm font-medium">Lembrete de Dívidas</span>
              <span className="text-[13px] text-muted-foreground mt-0.5">Aviso de vencimento de parcelamento 3 dias antes.</span>
            </div>
            <Switch checked={alertDebt} onCheckedChange={setAlertDebt} />
          </div>

          <hr className="border-border/50" />

          <div className="flex items-center justify-between">
            <div className="flex flex-col mr-4">
              <span className="text-sm font-medium">Flash Semanal (Weekly Digest)</span>
              <span className="text-[13px] text-muted-foreground mt-0.5">Receba um resumo financeiro toda sexta-feira às 18h no seu email.</span>
            </div>
            <Switch checked={weeklyDigest} onCheckedChange={setWeeklyDigest} />
          </div>
        </div>
        
        {saveError && (
          <div role="alert" className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}

        <div className="flex justify-end mt-4">
          <Button className="gap-2 rounded-xl" onClick={savePreferences}>
            <Save className="size-4" />
            Salvar Preferências
          </Button>
        </div>
      </div>
    </div>
  )
}
