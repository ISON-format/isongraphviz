"""Byte strings and cross-check values printed in design 45 rev 4 (sections 9.3, 10), copied verbatim.
make_corpus.py reproduces each before writing any row (design 45 section 9.7 steps 1-2)."""

# section 9.3: authored scenes and layouts (size, full SHA-256)
R7_LEN, R7_SHA = 1770, "55e18b31e31db39c447d0710c49c239dc6eece90e431478d9d41991b0bd29f52"
LR7_LEN, LR7_SHA = 587, "cdb6ef2e1accbb88c9993068d8fecdd11de32d9bade68ca319bd0a122718261c"
R8_LEN, R8_SHA = 4815, "2768d003679a7ff9d3d9e6dcc402b26cb01ac0c86a5a79a863e78266ce4839e9"
LR8_LEN, LR8_SHA = 398, "ef50f951745eaf9810065c7e8c55486dc9ebe476929839c0532efa3255760334"

# section 10, WE-1 GI08 (R3 + LR3, 900x600); and the retired GI03
GI08_STATE = '{"hidden":{"edges":[{"ord":"0","rel":"WORKS_AT","src":{"id":"s:alice","type":"person"},"tgt":{"id":"s:acme","type":"company"}}],"nodes":[{"id":"s:alice","type":"person"},{"id":"s:p1","type":"project"}]},"igr":"IGR/1","layout_sha256":"1f7c261ecbde0d0ed29e4bcc5c1bc9407d432fd44f4fcc436f0be6f815a55c09","scene_sha256":"67b15651eef194cec80dcf87c0b27c91cfba8ba2d8ab9d1180d8b252b3e4b4ec","selection":{"edges":[],"nodes":[]},"viewport":{"center_x":330690,"center_y":300000,"height":600,"width":900,"zoom":1116}}'
GI08_LEN, GI08_SHA = 504, "5a4226e204302c1afc7c5398cf817a14e6a5b12e3588ec2b78885f84a28e6423"
GI03_LEN, GI03_SHA = 473, "ef18206d75cb5cd70603d9ecc226c26e4301520c80f46b31d6404715981c44ec"

# WE-2 GI15 (R7 + LR7, 900x600)
GI15_STATE = '{"hidden":{"edges":[],"nodes":[{"id":"s:acme","type":"company"},{"id":"s:carol","type":"person"},{"id":"s:p1","type":"project"}]},"igr":"IGR/1","layout_sha256":"cdb6ef2e1accbb88c9993068d8fecdd11de32d9bade68ca319bd0a122718261c","scene_sha256":"55e18b31e31db39c447d0710c49c239dc6eece90e431478d9d41991b0bd29f52","selection":{"edges":[],"nodes":[]},"viewport":{"center_x":335328,"center_y":207293,"height":600,"width":900,"zoom":1819}}'
GI15_LEN, GI15_SHA = 431, "22f855e0f7ef65bc99fe01cbaf18ed7dd02ae8c85148cd21fd7b1bb128aba992"

# WE-3 GI16 (R8 + LR8, 900x600)
GI16_STATE = '{"hidden":{"edges":[],"nodes":[{"id":"i:1","type":"person"}]},"igr":"IGR/1","layout_sha256":"ef50f951745eaf9810065c7e8c55486dc9ebe476929839c0532efa3255760334","scene_sha256":"2768d003679a7ff9d3d9e6dcc402b26cb01ac0c86a5a79a863e78266ce4839e9","selection":{"edges":[],"nodes":[]},"viewport":{"center_x":593147,"center_y":187923,"height":600,"width":900,"zoom":1000}}'
GI16_LEN, GI16_SHA = 363, "6fc799ea6cb44709a46ea943b54462942e42c1cb9b51d8abe2d541cb2a78606e"

# WE-4 GI09 (HG + LHG, 900x600)
GI09_STATE = '{"hidden":{"edges":[],"nodes":[{"id":"i:1","type":"t"},{"id":"i:2","type":"t"},{"id":"s:a","type":"t"},{"id":"s:b","type":"t"},{"id":"s:c","type":"t"},{"id":"s:d","type":"t"}]},"igr":"IGR/1","layout_sha256":"9065b9c70a5e7aab349cb832d4f2fc7b56a825ad839cdd614a371ac368344369","scene_sha256":"7ea6fa1e7e9c47e2d0729e93aeecde87aaa9204a1fdf8f91a1e0be2699e53d93","selection":{"edges":[],"nodes":[]},"viewport":{"center_x":0,"center_y":8,"height":600,"width":900,"zoom":1000}}'
GI09_LEN, GI09_SHA = 468, "2f2479ef0c2c6523af2179995012e4e76418fb5c3b6126a24591e5478a72ec19"

# section 10, cross-check values for the other new files: file -> (size, SHA-256, hidden node ids in order)
XCHECK = {
    "states/GI10.state.json": (379, "7c9a6026006c6b6879d5a6f711252b033ff7a2e1c450ebbc987aabe3216727ac", ["s:a", "s:b"]),
    "states/GI11.state.json": (379, "ec5e27b113581480d87b84b143612e12b32c296608d9e9218079e74cb8744e83", ["s:d", "s:e"]),
    "states/GI12.state.json": (379, "83ff70c0f2f9da7e44a07b6f593a10aeaff4488220fc4daed4f71aa14df7f0a1", ["s:d", "s:e"]),
    "states/GI13.state.json": (332, "226e01d4cdc5191c439f119358cf1ff0ff9486afc2452e237699d370e98bfd1f", []),
    "states/GI14.state.json": (365, "045eb2cc4805d1d6d37c4f8ed946175d45949e5941529c5eab2466eb0efa60be", ["s:bob"]),
    "a11y/GA03.a11y.json": (1033, "6c0ce479e61f11170f88fa64c57e4902e052867b0d04d9b64e0b8a4f8c2d3a1e", None),
}
# GI14's viewport (centre, zoom), printed with its cross-check value
GI14_VIEWPORT = (250000, 250000, 1786)
