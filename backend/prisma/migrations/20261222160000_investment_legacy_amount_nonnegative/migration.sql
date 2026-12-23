-- O campo legado Investment.amount deixou de ser obrigatório: as posições
-- passaram a ser derivadas de InvestmentTransaction. Valores existentes são
-- positivos; apenas relaxa-se a constraint para permitir 0 em ativos novos.
ALTER TABLE "Investment" DROP CONSTRAINT "Investment_amount_positive_check";

ALTER TABLE "Investment" ADD CONSTRAINT "Investment_amount_nonnegative_check"
CHECK ("amount" >= 0);
