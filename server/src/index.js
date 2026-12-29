require("dotenv").config();
const express = require("express");
const path = require("path");
const db = require("./db");
const app = express();
app.use(express.json({limit:"1mb"}));
app.use(express.static(path.join(__dirname,"../../client")));
app.get("/api/health", async (_req,res)=>{try{await db.query("SELECT 1");res.json({status:"ok",database:"connected"})}catch(e){res.status(503).json({status:"error",database:"unavailable"})}});
app.get("/api/dashboard",async(_req,res)=>{try{const [e]=await db.query("SELECT COUNT(*) total FROM equipos");const [m]=await db.query("SELECT COUNT(*) total FROM mantenimientos");const [i]=await db.query("SELECT COUNT(*) total FROM insumos");const [r]=await db.query("SELECT COUNT(*) total FROM repuestos");const [u]=await db.query("SELECT COUNT(*) total FROM ubicaciones");const [a]=await db.query("SELECT COUNT(*) total FROM insumos WHERE Existencia<=StockMinimo");res.json({equipos:e[0].total,mantenimientos:m[0].total,insumos:i[0].total,repuestos:r[0].total,ubicaciones:u[0].total,alertas:a[0].total})}catch(err){res.status(500).json({error:"No se pudo cargar el resumen"})}});
const endpoints={
equipos:"SELECT e.EquipoID AS id,e.Codigo AS codigo,e.Nombre AS nombre,e.Tipo AS tipo,u.Nombre AS ubicacion FROM equipos e LEFT JOIN ubicaciones u ON u.UbicacionID=e.UbicacionID ORDER BY e.EquipoID DESC",
mantenimientos:"SELECT MantenimientoID AS id,EquipoID AS equipo,Tipo AS tipo,Fecha AS fecha,Estado AS estado FROM mantenimientos ORDER BY Fecha DESC",
insumos:"SELECT InsumoID AS id,Nombre AS nombre,Existencia AS existencia,StockMinimo AS minimo,Unidad AS unidad FROM insumos ORDER BY Nombre",
repuestos:"SELECT RepuestoID AS id,Codigo AS codigo,Nombre AS nombre,ExistenciaBuena AS existencia,ExistenciaDanada AS danados FROM repuestos ORDER BY Nombre",
ubicaciones:"SELECT UbicacionID AS id,Nombre AS nombre,Descripcion AS descripcion FROM ubicaciones ORDER BY Nombre"
};
for(const [route,sql] of Object.entries(endpoints)){app.get("/api/"+route,async(_req,res)=>{try{const [rows]=await db.query(sql);res.json(rows)}catch(err){res.status(500).json({error:"No se pudo consultar "+route})}})}
app.get("*",(_req,res)=>res.sendFile(path.join(__dirname,"../../client/index.html")));
const port=process.env.PORT||3000;
app.listen(port,()=>console.log("ManteniMax escuchando en puerto "+port));
