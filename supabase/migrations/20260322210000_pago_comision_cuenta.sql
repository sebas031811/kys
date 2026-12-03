alter table pagos_comision_vendedor
  add column if not exists cuenta_pago_id bigint references cuentas (id);

create index if not exists idx_pagos_comision_cuenta on pagos_comision_vendedor (cuenta_pago_id);