-- migration_13: remembers which cash-on-delivery option the customer chose (full / p1 / p2). Safe to run more than once.
alter table public.orders add column if not exists pay_plan text;
