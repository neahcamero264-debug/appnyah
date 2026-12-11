CREATE TABLE study_planner_data (
    owner_id UUID PRIMARY KEY,
    plans JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT study_planner_plans_is_array
        CHECK (jsonb_typeof(plans) = 'array')
);
