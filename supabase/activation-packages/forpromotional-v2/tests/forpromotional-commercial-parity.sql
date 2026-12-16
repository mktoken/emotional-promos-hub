-- Proposed PostgreSQL regression test. Run only in an isolated, authorized
-- database after SQL 22. This file is not executed by Vitest.
BEGIN;
DO $test$
DECLARE v_case jsonb; v_result jsonb; v_raised boolean;
BEGIN
  FOR v_case IN SELECT value FROM jsonb_array_elements($cases$
[
  {
    "name": "normal",
    "input": {
      "precio": 100,
      "precio_desc": 75
    },
    "expected": {
      "unit_cost": 75,
      "commercial_mode": "normal",
      "manual_review": false
    }
  },
  {
    "name": "normal above list",
    "input": {
      "precio": 50,
      "precio_desc": 75
    },
    "expected": {
      "unit_cost": 75,
      "commercial_mode": "normal",
      "manual_review": false
    }
  },
  {
    "name": "promotion",
    "input": {
      "precio": 100,
      "precio_desc": 75,
      "opc_promo": " s "
    },
    "expected": {
      "unit_cost": 75,
      "commercial_mode": "promotion",
      "manual_review": false
    }
  },
  {
    "name": "unique",
    "input": {
      "precio": 100,
      "precio_desc": 75,
      "opc_unico": "S"
    },
    "expected": {
      "unit_cost": 75,
      "commercial_mode": "unique",
      "manual_review": false
    }
  },
  {
    "name": "conflicting flags",
    "input": {
      "precio": 100,
      "precio_desc": 75,
      "opc_promo": "S",
      "opc_unico": "S"
    },
    "expected": {
      "unit_cost": 0,
      "commercial_mode": "review",
      "manual_review": true,
      "review_reason": "conflicting_commercial_flags"
    }
  },
  {
    "name": "conflict before missing price",
    "input": {
      "opc_promo": "S",
      "opc_unico": "S"
    },
    "expected": {
      "unit_cost": 0,
      "commercial_mode": "review",
      "manual_review": true,
      "review_reason": "conflicting_commercial_flags"
    }
  },
  {
    "name": "missing cost",
    "input": {
      "precio": 100,
      "opc_promo": "S"
    },
    "expected": {
      "unit_cost": 0,
      "commercial_mode": "review",
      "manual_review": true,
      "review_reason": "missing_or_invalid_precio_desc"
    }
  },
  {
    "name": "zero cost",
    "input": {
      "precio": 100,
      "precio_desc": 0
    },
    "expected": {
      "unit_cost": 0,
      "commercial_mode": "review",
      "manual_review": true,
      "review_reason": "missing_or_invalid_precio_desc"
    }
  },
  {
    "name": "negative cost",
    "input": {
      "precio": 100,
      "precio_desc": -1
    },
    "expected": {
      "unit_cost": 0,
      "commercial_mode": "review",
      "manual_review": true,
      "review_reason": "missing_or_invalid_precio_desc"
    }
  },
  {
    "name": "promotion above list",
    "input": {
      "precio": 50,
      "precio_desc": 75,
      "opc_promo": "S"
    },
    "expected": {
      "unit_cost": 0,
      "commercial_mode": "review",
      "manual_review": true,
      "review_reason": "precio_desc_above_precio"
    }
  },
  {
    "name": "unique above list",
    "input": {
      "precio": 50,
      "precio_desc": 75,
      "opc_unico": "S"
    },
    "expected": {
      "unit_cost": 0,
      "commercial_mode": "review",
      "manual_review": true,
      "review_reason": "precio_desc_above_precio"
    }
  },
  {
    "name": "missing list",
    "input": {
      "precio_desc": 75,
      "opc_promo": "S"
    },
    "expected": {
      "unit_cost": 75,
      "commercial_mode": "promotion",
      "manual_review": false
    }
  },
  {
    "name": "zero list",
    "input": {
      "precio": 0,
      "precio_desc": 75,
      "opc_unico": "S"
    },
    "expected": {
      "unit_cost": 75,
      "commercial_mode": "unique",
      "manual_review": false
    }
  },
  {
    "name": "formatted list",
    "input": {
      "precio": "$1,200.00",
      "precio_desc": 1000,
      "opc_promo": "S"
    },
    "expected": {
      "unit_cost": 1000,
      "commercial_mode": "promotion",
      "manual_review": false
    }
  },
  {
    "name": "nested flag",
    "input": {
      "precio": 100,
      "precio_desc": 75,
      "opc_unico": [
        [
          "ſ"
        ]
      ]
    },
    "expected": {
      "unit_cost": 75,
      "commercial_mode": "unique",
      "manual_review": false
    }
  },
  {
    "name": "invalid flag object",
    "input": {
      "precio": 100,
      "precio_desc": 75,
      "opc_promo": {
        "toString": null
      }
    },
    "raises": true
  }
]
$cases$::jsonb) LOOP
    IF v_case->>'raises' = 'true' THEN
      v_raised := false;
      BEGIN
        PERFORM public.pe_forpromotional_resolve_api_cost_v3(v_case->'input');
      EXCEPTION WHEN OTHERS THEN v_raised := true;
      END;
      IF NOT v_raised THEN RAISE EXCEPTION 'expected rejection: %', v_case->>'name'; END IF;
    ELSE
      v_result := public.pe_forpromotional_resolve_api_cost_v3(v_case->'input');
      IF v_result IS NULL OR NOT (v_result @> (v_case->'expected'))
         OR v_result->>'source' IS DISTINCT FROM 'forpromotional.api.precio_desc' THEN
        RAISE EXCEPTION 'commercial parity failed: %', v_case->>'name';
      END IF;
    END IF;
  END LOOP;
END
$test$;
ROLLBACK;
