using System;
using System.Drawing;
using System.Windows.Forms;

static class LiveTestWindow {
    [STAThread] static void Main(string[] args) {
        Application.EnableVisualStyles();
        using(var form=new Form{Text=args[0],ClientSize=new Size(500,290),StartPosition=FormStartPosition.CenterScreen,
            BackColor=Color.White,ForeColor=Color.Black,Font=new Font("Segoe UI",13)}) {
            var box=new CheckBox{Text="Show details",AutoSize=true,Left=24,Top=98};
            var field=new TextBox{AccessibleName="Project",Width=360,Left=24,Top=150};
            var button=new Button{Text="Continue",Width=145,Height=44,Left=24,Top=210};
            var other=new Button{Text="Back",Width=130,Height=44,Left=182,Top=210};
            var prompt=new Panel{Top=10,Left=12,Width=475,Height=80};
            prompt.Paint+=(s,e)=>{
                using(var f=new Font("Segoe UI",24,FontStyle.Bold))
                    e.Graphics.DrawString(args[1],f,Brushes.Navy,10,12);
            };
            form.Controls.AddRange(new Control[]{prompt,box,field,button,other});
            box.CheckedChanged+=(s,e)=>Console.WriteLine("checked="+box.Checked);
            field.TextChanged+=(s,e)=>Console.WriteLine("typed="+(field.Text==args[1]));
            button.Click+=(s,e)=>Console.WriteLine("continued");
            other.Click+=(s,e)=>Console.WriteLine("back");
            form.Shown+=(s,e)=>Console.WriteLine("ready");
            var thread=new System.Threading.Thread(()=>{
                string line;
                while((line=Console.ReadLine())!=null) {
                    if(line=="rename")form.BeginInvoke((Action)(()=>{button.Text="Changed";Console.WriteLine("renamed");}));
                    if(line=="close")break;
                }
                if(form.IsHandleCreated)form.BeginInvoke((Action)(()=>form.Close()));
            });
            thread.IsBackground=true;
            thread.Start();
            Application.Run(form);
        }
    }
}
