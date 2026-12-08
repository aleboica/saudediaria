export type TamanhoFonte = 'normal' | 'grande' | 'extra_grande';

export interface PerfilSaude {
  id: string;
  user_id: string;
  nome: string;
  email: string;
  data_nascimento: string | null;
  tipo_sanguineo: string | null;
  peso: number | null;
  altura: number | null;
  condicoes_saude: string[] | null;
  alergias: string[] | null;
  alergias_outros: string | null;
  contato_emergencia_nome: string | null;
  contato_emergencia_telefone: string | null;
  contato_emergencia_parentesco: string | null;
  convenio_medico: string | null;
  numero_carteirinha: string | null;
  observacoes_medicas: string | null;
  tamanho_fonte: TamanhoFonte;
  codigo_ajudante?: string | null;
  google_agenda_email?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Medicamento {
  id: string;
  user_id: string;
  nome: string;
  dosagem: string | null;
  forma: string | null;
  horarios: string[];
  frequencia: 'diario' | 'dias_alternados' | 'dias_especificos' | 'se_necessario';
  dias_semana: string[] | null;
  uso_continuo: boolean;
  data_inicio: string | null;
  data_fim: string | null;
  instrucoes: string | null;
  motivo: string | null;
  medico_prescritor: string | null;
  cor_etiqueta: string;
  ativo: boolean;
  created_at: string;
}

export interface RegistroDose {
  id: string;
  user_id: string;
  medicamento_id: string;
  data_dose: string;
  horario_previsto: string;
  status: 'pendente' | 'tomado' | 'adiado' | 'pulado';
  tomado_em: string | null;
  tomado_antes: boolean;
  adiado_ate: string | null;
  vezes_adiado: number;
  observacao: string | null;
  created_at: string;
}

export interface Consulta {
  id: string;
  user_id: string;
  tipo: 'Consulta' | 'Exame' | 'Retorno' | 'Vacina';
  especialidade: string;
  nome_medico: string | null;
  local_clinica: string | null;
  endereco: string | null;
  telefone_local: string | null;
  data_hora: string;
  preparacao: string | null;
  observacoes: string | null;
  proximo_retorno: string | null;
  status: 'agendada' | 'realizada' | 'cancelada';
  adicionado_google_agenda: boolean;
  created_at: string;
}

export interface DocumentoMedico {
  id: string;
  user_id: string;
  tipo: 'Receita' | 'Pedido Médico' | 'Exame' | 'Laudo' | 'Outro';
  titulo: string;
  data_documento: string | null;
  medico: string | null;
  especialidade: string | null;
  imagem_url: string | null;
  texto_extraido: string | null;
  dados_extraidos: Record<string, unknown> | null;
  consulta_id: string | null;
  enviado_google_agenda: boolean;
  observacoes: string | null;
  created_at: string;
}

export interface FinancialBill {
  id: string;
  user_id: string;
  serie_id: string;
  nome: string;
  valor: number;
  mes_referencia: string;
  data_vencimento: string;
  dia_vencimento: number;
  forma_pagamento: string;
  onde_pagar: string | null;
  link_pagamento: string | null;
  codigo_barras_ou_pix: string | null;
  recorrente_mensal: boolean;
  status: 'pendente' | 'pago';
  data_pagamento: string | null;
  enviado_google_agenda: boolean;
  observacoes: string | null;
  created_at: string;
}

export interface RentalIncome {
  id: string;
  user_id: string;
  serie_id: string;
  imovel_inquilino: string;
  valor: number;
  mes_referencia: string;
  data_prevista: string;
  dia_previsto: number;
  forma_recebimento: string;
  banco_destino: string;
  recorrente_mensal: boolean;
  status: 'pendente' | 'recebido';
  data_recebimento: string | null;
  enviado_google_agenda: boolean;
  observacoes: string | null;
  created_at: string;
}
