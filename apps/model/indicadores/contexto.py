from dataclasses import dataclass

from normativa import ValorTiempo

from .factor_bus import FactorBus
from red import Red
from simular import Escenario


@dataclass(frozen=True)
class Contexto:
    """Lo que recibe cada indicador: la red, la simulación sin y con proyecto, los períodos, los recorridos de buses, el valor del tiempo y el factor de bus."""

    red: Red
    base: Escenario
    esc: Escenario
    periodos: dict
    criterios: dict
    recorridos: tuple
    valor_tiempo: ValorTiempo
    factor_bus: FactorBus

    @property
    def horas_por_bin(self):
        return self.red.bin_s / 3600

    def bins_de(self, horas):
        """Bins de un período dado como [hora de inicio, hora de término]."""
        por_hora = round(3600 / self.red.bin_s)
        return range(horas[0] * por_hora, horas[1] * por_hora)
