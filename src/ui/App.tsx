import { useLoja } from '../data/store';
import { useRota } from './rota';
import { Agora } from './Agora';
import { Registro } from './Registro';
import { Mapa } from './Mapa';
import { Disciplina } from './Disciplina';
import { Ciclo } from './Ciclo';
import { Semana } from './Semana';
import { Analytics } from './Analytics';
import { Planilha } from './Planilha';
import { DadosTela } from './DadosTela';
import { Importar } from './Importar';
import { PedidoSenha } from './Senha';

export function App() {
  return (
    <>
      <Rotas />
      <PedidoSenha />
    </>
  );
}

function Rotas() {
  const { dados, pronto } = useLoja();
  const [r0, r1] = useRota();

  if (!dados) {
    if (!pronto) return <div className="tela papel" />;
    return r0 === 'dados' ? <DadosTela /> : <Importar primeira />;
  }
  switch (r0) {
    case 'registro': return <Registro key={r1} tarefaKey={r1} />;
    case 'mapa': return r1 ? <Disciplina chave={r1} /> : <Mapa />;
    case 'ciclo': return <Ciclo key={r1} sel={r1} />;
    case 'semana': return <Semana />;
    case 'analytics': return <Analytics />;
    case 'planilha': return <Planilha aba={r1} />;
    case 'dados': return <DadosTela />;
    case 'nova-trilha': return <Importar />;
    default: return <Agora />;
  }
}
