import express from 'express';
import mysql from 'mysql2/promise';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(express.static('public'));

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT || 3306,
    ssl: { rejectUnauthorized: false }
});

const s3 = new S3Client({
    endpoint: process.env.AWS_ENDPOINT,
    region: process.env.AWS_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
    }
});

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

app.get('/api/alumnos', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM alumno ORDER BY id DESC');
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/alumnos', upload.single('imagen'), async (req, res) => {
    try {
        const { nombre, apellidos, localidad } = req.body;
        
        if (!req.file) {
            return res.status(400).json({ error: 'La fotografía es obligatoria' });
        }

        const extension = path.extname(req.file.originalname);
        const nuevoNombreImagen = `${uuidv4()}${extension}`;

        const uploadParams = {
            Bucket: "ejer-21", 
            Key: nuevoNombreImagen,
            Body: req.file.buffer,
            ContentType: req.file.mimetype
        };

        await s3.send(new PutObjectCommand(uploadParams));

        const sql = 'INSERT INTO alumno (nombre, apellidos, localidad, imagen) VALUES (?, ?, ?, ?)';
        const [result] = await pool.query(sql, [nombre, apellidos, localidad, nuevoNombreImagen]);

        res.status(201).json({ id: result.insertId, msg: 'Alumno registrado con éxito' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/alumnos/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const [rows] = await pool.query('SELECT imagen FROM alumno WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Alumno no encontrado' });
        }

        const nombreImagen = rows[0].imagen;

        const deleteParams = {
            Bucket: "ejer-21",
            Key: nombreImagen
        };
        await s3.send(new DeleteObjectCommand(deleteParams));

        await pool.query('DELETE FROM alumno WHERE id = ?', [id]);

        res.json({ msg: 'Usuario y archivo borrados con éxito' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

if (process.env.NODE_ENV !== 'production') {
    const PORT = 3000;
    app.listen(PORT, () => console.log(`Servidor local corriendo en http://localhost:${PORT}`));
}

export default app;