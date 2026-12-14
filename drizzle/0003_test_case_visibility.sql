-- T6: every stored test case gets a `hidden` flag. Cases without one: the
-- first becomes visible (an example on the problem page), the rest hidden.
-- Cases that already have a flag keep it. Same rule as withVisibility() in
-- lib/coding/tests.ts. The app treats a missing flag as hidden anyway.
UPDATE problems p
SET test_cases = (
  SELECT jsonb_agg(
    CASE WHEN t.tc ? 'hidden' THEN t.tc
         ELSE t.tc || jsonb_build_object('hidden', t.ord > 1)
    END
    ORDER BY t.ord
  )
  FROM jsonb_array_elements(p.test_cases) WITH ORDINALITY AS t(tc, ord)
)
WHERE jsonb_typeof(p.test_cases) = 'array'
  AND jsonb_array_length(p.test_cases) > 0
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p.test_cases) AS e(tc) WHERE NOT (e.tc ? 'hidden')
  );
