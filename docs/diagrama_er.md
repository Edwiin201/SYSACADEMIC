# SYSACADEMIC - Diagrama ER de la version final (generado, Fase I)

```mermaid
erDiagram
    academic_periods {
        INTEGER id PK
        INTEGER institution_id FK
        STRING name
        STRING period_type
        DATE start_date
        DATE end_date
        BOOLEAN is_active
        DATETIME created_at
    }
    academic_programs {
        INTEGER id PK
        INTEGER institution_id FK
        STRING name
        STRING kind
        STRING code
        BOOLEAN is_active
        DATETIME created_at
    }
    attendance {
        INTEGER id PK
        INTEGER enrollment_id FK
        DATE date
        STRING status
        DATETIME created_at
    }
    auditoria {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER user_id FK
        STRING username
        STRING tabla
        STRING operacion
        BIG_INTEGER registro_id
        JSONB detalle
        DATETIME fecha
    }
    becas_convenios {
        INTEGER id PK
        INTEGER institution_id FK
        STRING name
        STRING tipo
        FLOAT valor
        DATE vigencia_fin
        BOOLEAN is_active
        DATETIME created_at
    }
    class_sessions {
        INTEGER id PK
        INTEGER assignment_id FK
        INTEGER salon_id FK
        DATE session_date
        TIME start_time
        STRING status
        DATETIME created_at
    }
    classrooms {
        INTEGER id PK
        INTEGER institution_id FK
        STRING name
        INTEGER capacity
        STRING notes
        BOOLEAN is_active
        DATETIME created_at
    }
    configuracion_institucion {
        INTEGER id PK
        INTEGER institution_id FK
        FLOAT nota_min
        FLOAT nota_max
        FLOAT nota_aprobatoria
        STRING tipo_periodo
        STRING moneda
        DATETIME created_at
        DATETIME updated_at
    }
    cuentas_por_cobrar {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER enrollment_id FK
        INTEGER period_id FK
        INTEGER concept_id FK
        FLOAT monto_original
        FLOAT saldo
        DATE due_date
        STRING estado
        DATETIME created_at
        DATETIME updated_at
    }
    enrollment_courses {
        INTEGER id PK
        INTEGER enrollment_id FK
        INTEGER subject_id FK
        BOOLEAN is_required
        INTEGER credits
        DATETIME created_at
    }
    enrollments {
        INTEGER id PK
        INTEGER student_id FK
        INTEGER period_id FK
        INTEGER program_id FK
        INTEGER grade_id FK
        INTEGER section_id FK
        INTEGER salon_id FK
        STRING status
        DATETIME enrolled_at
    }
    estudiante_beneficios {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER student_id FK
        INTEGER enrollment_id FK
        INTEGER beca_id FK
        FLOAT descuento
        BOOLEAN aplicado
        DATETIME created_at
    }
    evaluation_types {
        INTEGER id PK
        INTEGER institution_id FK
        STRING code
        STRING name
        FLOAT weight
        BOOLEAN is_active
        DATETIME created_at
    }
    evaluations {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER period_id FK
        INTEGER subperiod_id FK
        INTEGER subject_id FK
        INTEGER salon_id FK
        INTEGER evaluation_type_id FK
        STRING name
        DATETIME created_at
    }
    expedientes_egreso {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER enrollment_id FK
        STRING tipo
        DATE fecha
        FLOAT promedio_final
        INTEGER creditos_aprobados
        STRING motivo
        DATETIME creado_en
    }
    grade_levels {
        INTEGER id PK
        INTEGER program_id FK
        STRING name
        INTEGER order_index
        BOOLEAN is_active
        DATETIME created_at
    }
    grades {
        INTEGER id PK
        INTEGER enrollment_id FK
        INTEGER subject_id FK
        FLOAT partial_one
        FLOAT partial_two
        FLOAT partial_three
        FLOAT final_note
        STRING comment
        DATETIME recorded_at
    }
    grading_scales {
        INTEGER id PK
        INTEGER institution_id FK
        STRING name
        FLOAT max_value
        FLOAT min_pass_value
        DATETIME created_at
    }
    guardians {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER person_id FK
        INTEGER user_id FK
        STRING occupation
        BOOLEAN is_active
        DATETIME created_at
    }
    institutions {
        INTEGER id PK
        STRING name
        STRING type
        STRING acronym
        STRING ruc
        STRING address
        STRING phone
        STRING email
        DATETIME created_at
    }
    notas {
        INTEGER id PK
        INTEGER evaluation_id FK
        INTEGER enrollment_id FK
        FLOAT score
        STRING comment
        DATETIME created_at
        DATETIME updated_at
    }
    pago_detalles {
        INTEGER id PK
        INTEGER pago_id FK
        INTEGER cuenta_id FK
        FLOAT monto_abono
        DATETIME created_at
    }
    pagos {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER enrollment_id FK
        STRING numero_operacion
        STRING medio
        FLOAT monto_total
        STRING estado
        DATETIME fecha
    }
    payment_concepts {
        INTEGER id PK
        INTEGER institution_id FK
        STRING code
        STRING name
        FLOAT default_amount
        BOOLEAN is_active
        DATETIME created_at
    }
    payments {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER enrollment_id FK
        INTEGER period_id FK
        INTEGER concept_id FK
        FLOAT amount
        DATE due_date
        STRING status
        FLOAT paid_amount
        STRING payment_method
        STRING reference
        DATETIME paid_at
        DATETIME created_at
    }
    permissions {
        INTEGER id PK
        STRING code
        STRING module
        STRING description
    }
    persons {
        INTEGER id PK
        STRING document_type
        STRING document_number
        STRING first_name
        STRING last_name
        DATE birth_date
        STRING gender
        STRING phone
        STRING email
        STRING address
        DATETIME created_at
    }
    role_permissions {
        INTEGER role_id PK FK
        INTEGER permission_id PK FK
        DATETIME assigned_at
    }
    roles {
        INTEGER id PK
        STRING code
        STRING name
        STRING description
        BOOLEAN is_system
        BOOLEAN is_active
        DATETIME created_at
    }
    salon_waitlist {
        INTEGER id PK
        INTEGER salon_id FK
        INTEGER student_id FK
        INTEGER position
        STRING status
        DATETIME requested_at
    }
    salons {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER period_id FK
        INTEGER grade_id FK
        INTEGER section_id FK
        INTEGER classroom_id FK
        STRING shift
        INTEGER capacity
        BOOLEAN is_active
        DATETIME created_at
    }
    schedules {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER program_id FK
        INTEGER grade_id FK
        INTEGER section_id FK
        INTEGER subject_id FK
        INTEGER teacher_user_id FK
        INTEGER assignment_id FK
        STRING day_of_week
        TIME start_time
        TIME end_time
        STRING classroom
        DATETIME created_at
    }
    sections {
        INTEGER id PK
        INTEGER grade_id FK
        STRING name
        BOOLEAN is_active
        DATETIME created_at
    }
    student_attendance {
        INTEGER id PK
        INTEGER session_id FK
        INTEGER enrollment_id FK
        STRING status
        DATETIME created_at
    }
    student_guardians {
        INTEGER student_id PK FK
        INTEGER guardian_id PK FK
        STRING relationship
        BOOLEAN is_primary_contact
        BOOLEAN authorized_pickup
    }
    students {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER person_id FK
        INTEGER user_id FK
        STRING first_name
        STRING last_name
        STRING document_type
        STRING document_number
        DATE birth_date
        STRING gender
        STRING address
        STRING phone
        STRING email
        STRING representative_name
        STRING representative_phone
        STRING representative_email
        BOOLEAN is_active
        DATETIME created_at
    }
    study_plan_courses {
        INTEGER id PK
        INTEGER plan_id FK
        INTEGER subject_id FK
        INTEGER credits
        BOOLEAN is_required
        INTEGER order_index
    }
    study_plans {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER program_id FK
        STRING name
        STRING description
        INTEGER total_credits
        BOOLEAN is_active
        DATETIME created_at
    }
    subjects {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER program_id FK
        INTEGER grade_id FK
        STRING name
        STRING code
        INTEGER credits
        FLOAT weekly_hours
        BOOLEAN is_active
        DATETIME created_at
    }
    subperiods {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER period_id FK
        STRING name
        INTEGER position
        BOOLEAN is_active
        BOOLEAN is_closed
        DATETIME created_at
    }
    teacher_assignments {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER period_id FK
        INTEGER teacher_id FK
        INTEGER subject_id FK
        INTEGER program_id FK
        INTEGER grade_id FK
        INTEGER section_id FK
        INTEGER salon_id FK
        BOOLEAN is_active
        DATETIME created_at
    }
    teachers {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER person_id FK
        INTEGER user_id FK
        STRING code
        STRING specialty
        DATE hire_date
        BOOLEAN is_active
        DATETIME created_at
    }
    users {
        INTEGER id PK
        INTEGER institution_id FK
        INTEGER person_id FK
        INTEGER role_id FK
        STRING username
        STRING email
        STRING full_name
        STRING hashed_password
        BOOLEAN is_active
        DATETIME created_at
    }
    academic_periods ||--o{ institutions : "fk"
    academic_programs ||--o{ institutions : "fk"
    becas_convenios ||--o{ institutions : "fk"
    classrooms ||--o{ institutions : "fk"
    configuracion_institucion ||--o{ institutions : "fk"
    evaluation_types ||--o{ institutions : "fk"
    grading_scales ||--o{ institutions : "fk"
    payment_concepts ||--o{ institutions : "fk"
    role_permissions ||--o{ permissions : "fk"
    role_permissions ||--o{ roles : "fk"
    users ||--o{ roles : "fk"
    users ||--o{ persons : "fk"
    users ||--o{ institutions : "fk"
    auditoria ||--o{ users : "fk"
    auditoria ||--o{ institutions : "fk"
    grade_levels ||--o{ academic_programs : "fk"
    guardians ||--o{ persons : "fk"
    guardians ||--o{ users : "fk"
    guardians ||--o{ institutions : "fk"
    students ||--o{ institutions : "fk"
    students ||--o{ users : "fk"
    students ||--o{ persons : "fk"
    study_plans ||--o{ institutions : "fk"
    study_plans ||--o{ academic_programs : "fk"
    subperiods ||--o{ institutions : "fk"
    subperiods ||--o{ academic_periods : "fk"
    teachers ||--o{ institutions : "fk"
    teachers ||--o{ users : "fk"
    teachers ||--o{ persons : "fk"
    sections ||--o{ grade_levels : "fk"
    student_guardians ||--o{ students : "fk"
    student_guardians ||--o{ guardians : "fk"
    subjects ||--o{ grade_levels : "fk"
    subjects ||--o{ academic_programs : "fk"
    subjects ||--o{ institutions : "fk"
    salons ||--o{ classrooms : "fk"
    salons ||--o{ institutions : "fk"
    salons ||--o{ sections : "fk"
    salons ||--o{ academic_periods : "fk"
    salons ||--o{ grade_levels : "fk"
    study_plan_courses ||--o{ study_plans : "fk"
    study_plan_courses ||--o{ subjects : "fk"
    enrollments ||--o{ academic_periods : "fk"
    enrollments ||--o{ students : "fk"
    enrollments ||--o{ grade_levels : "fk"
    enrollments ||--o{ salons : "fk"
    enrollments ||--o{ academic_programs : "fk"
    enrollments ||--o{ sections : "fk"
    evaluations ||--o{ institutions : "fk"
    evaluations ||--o{ subperiods : "fk"
    evaluations ||--o{ subjects : "fk"
    evaluations ||--o{ academic_periods : "fk"
    evaluations ||--o{ evaluation_types : "fk"
    evaluations ||--o{ salons : "fk"
    salon_waitlist ||--o{ students : "fk"
    salon_waitlist ||--o{ salons : "fk"
    teacher_assignments ||--o{ teachers : "fk"
    teacher_assignments ||--o{ institutions : "fk"
    teacher_assignments ||--o{ salons : "fk"
    teacher_assignments ||--o{ academic_programs : "fk"
    teacher_assignments ||--o{ academic_periods : "fk"
    teacher_assignments ||--o{ sections : "fk"
    teacher_assignments ||--o{ subjects : "fk"
    teacher_assignments ||--o{ grade_levels : "fk"
    attendance ||--o{ enrollments : "fk"
    class_sessions ||--o{ salons : "fk"
    class_sessions ||--o{ teacher_assignments : "fk"
    cuentas_por_cobrar ||--o{ enrollments : "fk"
    cuentas_por_cobrar ||--o{ payment_concepts : "fk"
    cuentas_por_cobrar ||--o{ academic_periods : "fk"
    cuentas_por_cobrar ||--o{ institutions : "fk"
    enrollment_courses ||--o{ subjects : "fk"
    enrollment_courses ||--o{ enrollments : "fk"
    estudiante_beneficios ||--o{ institutions : "fk"
    estudiante_beneficios ||--o{ students : "fk"
    estudiante_beneficios ||--o{ enrollments : "fk"
    estudiante_beneficios ||--o{ becas_convenios : "fk"
    expedientes_egreso ||--o{ institutions : "fk"
    expedientes_egreso ||--o{ enrollments : "fk"
    grades ||--o{ subjects : "fk"
    grades ||--o{ enrollments : "fk"
    notas ||--o{ enrollments : "fk"
    notas ||--o{ evaluations : "fk"
    pagos ||--o{ institutions : "fk"
    pagos ||--o{ enrollments : "fk"
    payments ||--o{ enrollments : "fk"
    payments ||--o{ academic_periods : "fk"
    payments ||--o{ institutions : "fk"
    payments ||--o{ payment_concepts : "fk"
    schedules ||--o{ subjects : "fk"
    schedules ||--o{ grade_levels : "fk"
    schedules ||--o{ teacher_assignments : "fk"
    schedules ||--o{ academic_programs : "fk"
    schedules ||--o{ sections : "fk"
    schedules ||--o{ users : "fk"
    schedules ||--o{ institutions : "fk"
    pago_detalles ||--o{ pagos : "fk"
    pago_detalles ||--o{ cuentas_por_cobrar : "fk"
    student_attendance ||--o{ class_sessions : "fk"
    student_attendance ||--o{ enrollments : "fk"
```
