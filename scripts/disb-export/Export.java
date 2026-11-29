import org.apache.lucene.index.*;
import org.apache.lucene.store.*;
import org.apache.lucene.document.*;
import java.nio.file.*;
import java.io.*;
import java.util.*;
public class Export {
  static String esc(String s){ StringBuilder b=new StringBuilder("\""); for(char c: s.toCharArray()){ switch(c){case '"':b.append("\\\"");break;case '\\':b.append("\\\\");break;case '\n':b.append("\\n");break;case '\r':b.append("\\r");break;case '\t':b.append("\\t");break;default: if(c<0x20) b.append(String.format("\\u%04x",(int)c)); else b.append(c);} } return b.append("\"").toString(); }
  public static void main(String[] a) throws Exception {
    try (Directory d = FSDirectory.open(Paths.get(a[0])); DirectoryReader r = DirectoryReader.open(d);
         PrintWriter out = new PrintWriter(new BufferedWriter(new OutputStreamWriter(new FileOutputStream(a[1]),"UTF-8")))) {
      StoredFields sf = r.storedFields();
      for (int i=0;i<r.maxDoc();i++) {
        Document doc = sf.document(i);
        LinkedHashMap<String,List<String>> m = new LinkedHashMap<>();
        for (IndexableField f : doc) m.computeIfAbsent(f.name(), k->new ArrayList<>()).add(f.stringValue());
        StringBuilder b = new StringBuilder("{");
        boolean first=true;
        for (var e : m.entrySet()) { if(!first) b.append(","); first=false; b.append(esc(e.getKey())).append(":[");
          for(int j=0;j<e.getValue().size();j++){ if(j>0) b.append(","); String v=e.getValue().get(j); b.append(esc(v==null?"":v)); } b.append("]"); }
        b.append("}");
        out.println(b);
      }
    }
  }
}
