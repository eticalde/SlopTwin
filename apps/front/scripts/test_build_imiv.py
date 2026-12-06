from build_imiv import USE_CATEGORIES, name_mix, similar_studies, use_mix


def test_use_mix_splits_mixed_uses():
    mix = dict(zip(USE_CATEGORIES, use_mix({"Vivienda/Comercio": 100, "Bodegas": 100})))
    assert mix["vivienda"] == mix["comercio"] == 0.25
    assert mix["productivo"] == 0.5
    assert use_mix({"No aplica": 10}) is None


def test_name_mix_reads_use_from_name():
    mix = dict(zip(USE_CATEGORIES, name_mix("IMIV Mayor Colegios Hellens y San Martín - DESISTIDO")))
    assert mix["educacion"] == 1
    assert name_mix("IMIV Edificio Matta") is None


def test_similar_studies_ranks_same_profile_first_and_skips_own_group():
    def study(i, grupo, usos, m2):
        return {"id": i, "nombre": i, "grupo": grupo, "usos": usos, "superficie_m2": m2, "veh_h_pt": None}

    details = [
        study("mall", "a", {"Comercio": 20000}, 20000),
        study("mall-v2", "a", {"Comercio": 21000}, 21000),
        study("strip", "b", {"Comercio": 5000}, 18000),
        study("bodega", "c", {"Bodegas": 30000}, 30000),
        study("edificio", "d", {"Vivienda": 9000}, 12000),
        study("sin-usos", "e", None, 9000),
    ]
    result = similar_studies(details)
    assert "sin-usos" not in result
    assert [s["id"] for s in result["mall"]][0] == "strip"
    assert "mall-v2" not in [s["id"] for s in result["mall"]]


if __name__ == "__main__":
    test_use_mix_splits_mixed_uses()
    test_name_mix_reads_use_from_name()
    test_similar_studies_ranks_same_profile_first_and_skips_own_group()
    print("ok")
