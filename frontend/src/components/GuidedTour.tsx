import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { driver, type Driver, type DriveStep } from 'driver.js'
import 'driver.js/dist/driver.css'
import { TOURS } from '../lib/tours'

let activeDriver: Driver | null = null

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Hook que devuelve `startTour(id)`: navega al módulo de la guía y ejecuta el
 * recorrido con spotlight (driver.js). El resto de la pantalla queda atenuado y
 * solo se ilumina el elemento del paso actual, con su globo explicativo.
 */
export function useTourRunner() {
  const navigate = useNavigate()
  const location = useLocation()

  return useCallback(
    async (id: string) => {
      const tour = TOURS.find((t) => t.id === id)
      if (!tour) return

      // Cierra un tour anterior si sigue abierto.
      if (activeDriver) {
        activeDriver.destroy()
        activeDriver = null
      }

      // Navega al módulo y deja que React pinte la página.
      if (location.pathname !== tour.route) {
        navigate(tour.route)
        await wait(400)
      }

      const steps: DriveStep[] = tour.steps.map((step) => ({
        element: step.element,
        // Si el elemento no aparece (lista vacía, rol sin permiso…), el paso
        // se salta en lugar de romper el recorrido.
        skipMissingElement: true,
        // Espera breve a que carguen datos asíncronos antes de saltarlo.
        waitForElement: step.waitFor ?? 1500,
        // El elemento se ilumina pero no es clicable: se avanza con Siguiente.
        disableActiveInteraction: true,
        onHighlightStarted: step.activate
          ? () => {
              // Clic programático (p. ej. cambiar de pestaña) al entrar al paso.
              const selector = step.activate
              if (selector) document.querySelector<HTMLElement>(selector)?.click()
            }
          : undefined,
        popover: {
          title: step.title,
          description: step.desc,
          side: step.side ?? 'bottom',
          align: 'center',
        },
      }))

      const instance = driver({
        steps,
        animate: true,
        smoothScroll: true,
        allowClose: true,
        overlayColor: '#170e22',
        overlayOpacity: 0.82,
        stagePadding: 6,
        stageRadius: 10,
        popoverOffset: 10,
        showProgress: true,
        progressText: '{{current}} de {{total}}',
        nextBtnText: 'Siguiente',
        prevBtnText: 'Atrás',
        doneBtnText: '¡Listo!',
        closeBtnLabel: 'Cerrar guía',
        onDestroyed: () => {
          if (activeDriver === instance) activeDriver = null
        },
      })
      activeDriver = instance
      instance.drive()
    },
    [location.pathname, navigate],
  )
}
