# 北京地铁离线数据

- 线路、停站、参考班次和常规站内换乘估时来自 [Beijing-Subway-Tools](https://github.com/Mick235711/Beijing-Subway-Tools/tree/78b0cb9fe1c6fe37aef3fe56d93b2f1df3091bea) 的 2026 年 12 月 2 日版本，使用 MIT 许可证，见 [TIMETABLE-LICENSE.txt](TIMETABLE-LICENSE.txt)。2026 年 11 月 24 日和 28 日用于匹配工作日、双休日规则。各线路标注的资料日期介于 2025 年 1 月和 2026 年 11 月之间，换乘估时也有多种来源。
- 车站位置来自 [Geofabrik 北京 OSM 提取包](https://download.geofabrik.de/asia/china/beijing/) 的 2026 年 12 月 3 日下载版本。经纬度为 WGS84。[coordinates.json](coordinates.json) 记录匹配后的站点位置及对应 OSM 元素编号。© OpenStreetMap contributors，[ODbL 1.0](https://www.openstreetmap.org/copyright)。地图中的线段连接这些站点，用于示意线路走向。
- 同名独立车站按线路保留，例如木樨地和大钟寺。亦庄 T1 线的泰河路站采用 [运营方站名](https://www.mtr.bj.cn/service/line/distable/Yizhuang%20T1%20Line.html)，保留上游拼写用于搜索。

查询从所选出发站开始，使用参考日班次、列车停站及常规站内换乘时间估算。同线换乘采用一分钟最小接续时间。列车跨午夜时沿用对应参考日的后续班次，查询不会自动跳到下一服务日。估时范围包括等车、乘车和常规站内换乘。站内时段性捷径、站外虚拟换乘、房山线与 9 号线跨线直通、实时变化及下车后走向地面出口的用时未计入。八角游乐园站按参考日运营状态不提供选择。[北京地铁运营公告](https://www.bjsubway.com/news/qyxw/yyzd/2026-05-16/129685.html)

重新生成需要上述上游仓库，以及 Python 3.11+ 和 `pyjson5`、`questionary`、`pypinyin`。直接运行 `python3 build-metro.py /path/to/Beijing-Subway-Tools` 会沿用已匹配的坐标。需要根据 PBF 重新匹配时，安装 `osmium` 并增加 `--osm /path/to/beijing.osm.pbf`。
